/**
 * pvpTransport.ts — Zero-Server Star P2P WebRTC + BroadcastChannel + /api/pvp/signal Relay
 * + Manual Compressed Offer/Reply Handshake + 15s Host-Drop Checkpoint Recovery.
 */

import {
  PvpMatchState,
  encodeSignalPayload,
  decodeSignalPayload,
  maskMidMatchSolutions,
  normalizeRoomCode,
} from './pvpEngine';
import type { PvpPlayerIdentity } from './pvpIdentity';
import type { EvaluationResult } from './challengeEvaluator';
import { getPvpSignalEndpoint } from './desktopRuntime';

export type NatStatus = 'checking' | 'p2p-ready' | 'relay-only' | 'unavailable';

export type PvpWireMessage =
  | { type: 'join-request'; identity: PvpPlayerIdentity }
  | { type: 'ready-toggle'; playerId: string; ready: boolean }
  | { type: 'identity-update'; identity: PvpPlayerIdentity }
  | {
      type: 'submit-round';
      playerId: string;
      roundIdx: number;
      challengeId: number;
      sql: string;
      evalResult: Pick<EvaluationResult, 'isCorrect' | 'status' | 'runtimeMs'>;
    }
  | { type: 'player-status'; playerId: string; status: 'coding' | 'testing' }
  | { type: 'state-sync'; match: PvpMatchState; sentAtMs: number };

const STUN_CONFIG: RTCConfiguration = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }],
};

/**
 * Strips bulky mDNS / unroutable boilerplate or waits max 1.8s for ICE gathering to finish
 * so SDP codes stay small and connections open swiftly.
 */
async function gatherIceComplete(pc: RTCPeerConnection, maxWaitMs = 1800): Promise<void> {
  if (pc.iceGatheringState === 'complete') return;
  await new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, maxWaitMs);
    const check = () => {
      if (pc.iceGatheringState === 'complete') {
        clearTimeout(timer);
        pc.removeEventListener('icegatheringstatechange', check);
        resolve();
      }
    };
    pc.addEventListener('icegatheringstatechange', check);
  });
}

export async function probeWebRtcConnectivity(timeoutMs = 3500): Promise<NatStatus> {
  if (typeof window === 'undefined' || typeof RTCPeerConnection === 'undefined') {
    return 'unavailable';
  }
  let pc: RTCPeerConnection | null = null;
  try {
    pc = new RTCPeerConnection(STUN_CONFIG);
    pc.createDataChannel('probe');
    let hasSrflx = false;
    let hasHost = false;

    const done = new Promise<NatStatus>((resolve) => {
      const timer = setTimeout(() => {
        resolve(hasSrflx ? 'p2p-ready' : hasHost ? 'relay-only' : 'unavailable');
      }, timeoutMs);

      pc!.onicecandidate = (ev) => {
        if (!ev.candidate) {
          clearTimeout(timer);
          resolve(hasSrflx ? 'p2p-ready' : hasHost ? 'relay-only' : 'unavailable');
          return;
        }
        const cand = ev.candidate.candidate || '';
        if (cand.includes('typ srflx')) {
          hasSrflx = true;
          clearTimeout(timer);
          resolve('p2p-ready');
        } else if (cand.includes('typ host')) {
          hasHost = true;
        }
      };
    });

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    return await done;
  } catch {
    return 'unavailable';
  } finally {
    try {
      pc?.close();
    } catch {}
  }
}

export function saveMatchCheckpoint(match: PvpMatchState): void {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.setItem(
      `exnihilo_pvp_ckpt_${match.roomCode}`,
      JSON.stringify({ savedAt: Date.now(), match })
    );
  } catch {}
}

export function loadMatchCheckpoint(roomCode: string): PvpMatchState | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(`exnihilo_pvp_ckpt_${normalizeRoomCode(roomCode)}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed?.match || null;
  } catch {
    return null;
  }
}

export interface PvpTransportCallbacks {
  onWireMessage: (msg: PvpWireMessage) => void;
  onPeerCountChange?: (connectedCount: number) => void;
  onConnectionIssue?: (msg: string) => void;
}

/**
 * Unified Dual-Layer Transport:
 * - BroadcastChannel for instant same-browser multi-tab sync
 * - Star WebRTC DataChannels for cross-device friends (/api/pvp/signal relay OR manual SDP codes)
 */
export class PvpRoomTransport {
  private roomCode: string;
  private localIdentity: PvpPlayerIdentity;
  private isHost: boolean;
  private callbacks: PvpTransportCallbacks;
  private bc: BroadcastChannel | null = null;
  private peers = new Map<string, { pc: RTCPeerConnection; dc: RTCDataChannel | null }>();
  private handledOfferTimes = new Map<string, number>();
  private relayPollTimer: ReturnType<typeof setInterval> | null = null;
  private destroyed = false;

  constructor(
    roomCode: string,
    localIdentity: PvpPlayerIdentity,
    isHost: boolean,
    callbacks: PvpTransportCallbacks
  ) {
    this.roomCode = normalizeRoomCode(roomCode);
    this.localIdentity = localIdentity;
    this.isHost = isHost;
    this.callbacks = callbacks;

    if (typeof BroadcastChannel !== 'undefined') {
      this.bc = new BroadcastChannel(`exnihilo_pvp_${this.roomCode}`);
      this.bc.onmessage = (ev) => {
        if (this.destroyed || !ev?.data) return;
        this.callbacks.onWireMessage(ev.data as PvpWireMessage);
      };
    }
  }

  public broadcast(msg: PvpWireMessage): void {
    if (this.destroyed) return;

    // Mask peer SQL in outbound state-sync while race is active
    const payloadToSend =
      msg.type === 'state-sync' && !this.isHost
        ? msg
        : msg;

    try {
      const bcMsg =
        payloadToSend.type === 'state-sync'
          ? { ...payloadToSend, match: maskMidMatchSolutions(payloadToSend.match, '__bc_masked__') }
          : payloadToSend;
      this.bc?.postMessage(bcMsg);
    } catch {}

    const serialized = JSON.stringify(payloadToSend);
    for (const [peerKey, peer] of this.peers.entries()) {
      if (peer.dc && peer.dc.readyState === 'open') {
        try {
          if (payloadToSend.type === 'state-sync') {
            const customMsg: PvpWireMessage = {
              ...payloadToSend,
              match: maskMidMatchSolutions(payloadToSend.match, peerKey),
            };
            peer.dc.send(JSON.stringify(customMsg));
          } else {
            peer.dc.send(serialized);
          }
        } catch {}
      }
    }
  }

  public sendToHost(msg: PvpWireMessage): void {
    if (this.destroyed) return;
    try {
      this.bc?.postMessage(msg);
    } catch {}

    const hostPeer = this.peers.get('HOST');
    if (hostPeer?.dc && hostPeer.dc.readyState === 'open') {
      try {
        hostPeer.dc.send(JSON.stringify(msg));
      } catch {}
    }
  }

  /** Host announces room to /api/pvp/signal and polls for incoming friend WebRTC offers */
  public async startHostRelay(): Promise<void> {
    if (!this.isHost || this.destroyed) return;
    try {
      await fetch(getPvpSignalEndpoint(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'host-announce',
          roomCode: this.roomCode,
          peerId: this.localIdentity.playerId,
          displayName: this.localIdentity.displayName,
          avatarId: this.localIdentity.avatarId,
          accentColor: this.localIdentity.accentColor,
        }),
      });
    } catch {}

    this.relayPollTimer = setInterval(() => this.pollHostSignals(), 2000);
  }

  public stopRelayPolling(): void {
    if (this.relayPollTimer) {
      clearInterval(this.relayPollTimer);
      this.relayPollTimer = null;
    }
  }

  private async pollHostSignals(): Promise<void> {
    if (this.destroyed || !this.isHost) return;
    try {
      const res = await fetch(`${getPvpSignalEndpoint()}?roomCode=${encodeURIComponent(this.roomCode)}`, {
        cache: 'no-store',
      });
      if (!res.ok) return;
      const data = await res.json();
      const offers = data?.room?.offersByGuestId;
      if (!offers || typeof offers !== 'object') return;

      for (const [guestId, offer] of Object.entries<any>(offers)) {
        const lastSeen = this.handledOfferTimes.get(guestId) || 0;
        if (offer.updatedAt > lastSeen && offer.sdp) {
          this.handledOfferTimes.set(guestId, offer.updatedAt);
          const answerSdp = await this.acceptGuestOffer(guestId, offer.sdp);
          if (answerSdp) {
            await fetch(getPvpSignalEndpoint(), {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                action: 'host-answer',
                roomCode: this.roomCode,
                targetGuestId: guestId,
                sdp: answerSdp,
              }),
            });
          }
        }
      }
    } catch {}
  }

  private wireDataChannel(peerKey: string, dc: RTCDataChannel) {
    dc.onmessage = (ev) => {
      if (this.destroyed) return;
      try {
        const parsed = JSON.parse(String(ev.data)) as PvpWireMessage;
        this.callbacks.onWireMessage(parsed);
      } catch {}
    };
    dc.onopen = () => {
      this.emitConnectedCount();
      if (!this.isHost) {
        this.sendToHost({ type: 'join-request', identity: this.localIdentity });
      }
    };
    dc.onclose = () => {
      this.peers.delete(peerKey);
      this.emitConnectedCount();
    };
  }

  private emitConnectedCount() {
    let open = 0;
    for (const p of this.peers.values()) {
      if (p.dc?.readyState === 'open') open++;
    }
    this.callbacks.onPeerCountChange?.(open);
  }

  /** Host accepts a remote Guest's Offer SDP and returns Host's Answer SDP */
  public async acceptGuestOffer(guestId: string, offerSdp: string): Promise<string | null> {
    if (typeof RTCPeerConnection === 'undefined') return null;
    try {
      this.peers.get(guestId)?.pc.close();
      const pc = new RTCPeerConnection(STUN_CONFIG);
      const entry = { pc, dc: null as RTCDataChannel | null };
      this.peers.set(guestId, entry);

      pc.ondatachannel = (ev) => {
        entry.dc = ev.channel;
        this.wireDataChannel(guestId, ev.channel);
      };

      await pc.setRemoteDescription({ type: 'offer', sdp: offerSdp });
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await gatherIceComplete(pc);
      return pc.localDescription?.sdp || null;
    } catch {
      return null;
    }
  }

  /** Guest creates Offer SDP and either sends via /api/pvp/signal relay or returns compressed code */
  public async createGuestOfferCode(connectViaRelay: boolean): Promise<string | null> {
    if (typeof RTCPeerConnection === 'undefined') return null;
    try {
      this.peers.get('HOST')?.pc.close();
      const pc = new RTCPeerConnection(STUN_CONFIG);
      const dc = pc.createDataChannel('exnihilo-pvp');
      this.peers.set('HOST', { pc, dc });
      this.wireDataChannel('HOST', dc);

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await gatherIceComplete(pc);

      const sdp = pc.localDescription?.sdp;
      if (!sdp) return null;

      if (connectViaRelay) {
        const res = await fetch(getPvpSignalEndpoint(), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'guest-offer',
            roomCode: this.roomCode,
            peerId: this.localIdentity.playerId,
            displayName: this.localIdentity.displayName,
            avatarId: this.localIdentity.avatarId,
            accentColor: this.localIdentity.accentColor,
            sdp,
          }),
        });
        if (!res.ok) {
          this.callbacks.onConnectionIssue?.('Room not found or full on signaling relay.');
        } else {
          this.relayPollTimer = setInterval(() => this.pollGuestAnswer(), 1800);
        }
      }

      return await encodeSignalPayload({
        v: 1,
        type: 'offer',
        roomCode: this.roomCode,
        senderId: this.localIdentity.playerId,
        senderName: this.localIdentity.displayName,
        avatarId: this.localIdentity.avatarId,
        accentColor: this.localIdentity.accentColor,
        sdp,
      });
    } catch {
      return null;
    }
  }

  private async pollGuestAnswer(): Promise<void> {
    if (this.destroyed || this.isHost) return;
    try {
      const res = await fetch(`${getPvpSignalEndpoint()}?roomCode=${encodeURIComponent(this.roomCode)}`, {
        cache: 'no-store',
      });
      if (!res.ok) return;
      const data = await res.json();
      const answerRec = data?.room?.answersByGuestId?.[this.localIdentity.playerId];
      const hostPeer = this.peers.get('HOST');
      if (answerRec?.sdp && hostPeer && !hostPeer.pc.remoteDescription) {
        await hostPeer.pc.setRemoteDescription({ type: 'answer', sdp: answerRec.sdp });
        this.stopRelayPolling();
      }
    } catch {}
  }

  /** Manual zero-server 1v1 fallback: Host builds an Offer Invite Code or Guest answers Host Invite */
  public async generateManualHostOfferCode(
    config: PvpMatchState['config'],
    questionIds: number[]
  ): Promise<string | null> {
    if (typeof RTCPeerConnection === 'undefined') return null;
    const pc = new RTCPeerConnection(STUN_CONFIG);
    const dc = pc.createDataChannel('exnihilo-pvp');
    const slotKey = `manual-${Date.now()}`;
    this.peers.set(slotKey, { pc, dc });
    this.wireDataChannel(slotKey, dc);

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await gatherIceComplete(pc);
    if (!pc.localDescription?.sdp) return null;

    return encodeSignalPayload({
      v: 1,
      type: 'offer',
      roomCode: this.roomCode,
      senderId: this.localIdentity.playerId,
      senderName: this.localIdentity.displayName,
      avatarId: this.localIdentity.avatarId,
      accentColor: this.localIdentity.accentColor,
      sdp: pc.localDescription.sdp,
      config,
      questionIds,
    });
  }

  public async acceptManualAnswerCode(answerCode: string): Promise<boolean> {
    const parsed = await decodeSignalPayload(answerCode);
    if (!parsed || parsed.type !== 'answer') return false;
    for (const [key, peer] of this.peers.entries()) {
      if (key.startsWith('manual-') && !peer.pc.remoteDescription) {
        await peer.pc.setRemoteDescription({ type: 'answer', sdp: parsed.sdp });
        return true;
      }
    }
    return false;
  }

  public async replyToManualHostOffer(offerCode: string): Promise<{ answerCode: string; roomCode: string } | null> {
    if (typeof RTCPeerConnection === 'undefined') return null;
    const parsed = await decodeSignalPayload(offerCode);
    if (!parsed || parsed.type !== 'offer') return null;

    const pc = new RTCPeerConnection(STUN_CONFIG);
    const entry = { pc, dc: null as RTCDataChannel | null };
    this.peers.set('HOST', entry);
    pc.ondatachannel = (ev) => {
      entry.dc = ev.channel;
      this.wireDataChannel('HOST', ev.channel);
    };

    await pc.setRemoteDescription({ type: 'offer', sdp: parsed.sdp });
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    await gatherIceComplete(pc);
    if (!pc.localDescription?.sdp) return null;

    const answerCode = await encodeSignalPayload({
      v: 1,
      type: 'answer',
      roomCode: parsed.roomCode,
      senderId: this.localIdentity.playerId,
      senderName: this.localIdentity.displayName,
      avatarId: this.localIdentity.avatarId,
      accentColor: this.localIdentity.accentColor,
      sdp: pc.localDescription.sdp,
    });
    return { answerCode, roomCode: parsed.roomCode };
  }

  public destroy(): void {
    this.destroyed = true;
    this.stopRelayPolling();
    try {
      this.bc?.close();
    } catch {}
    for (const peer of this.peers.values()) {
      try {
        peer.dc?.close();
        peer.pc.close();
      } catch {}
    }
    this.peers.clear();
  }
}
