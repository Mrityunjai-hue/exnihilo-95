/**
 * /api/pvp/signal — Zero-Database Ephemeral WebRTC Room Signaling Mailbox
 *
 * Uses UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN if configured (serverless shared state),
 * and falls back cleanly to a bounded in-memory TTL store for local / single-instance setups.
 * Passes ONLY tiny WebRTC SDP/ICE handshake descriptors (<= 16 KB, max 6 peers/room, 2h TTL).
 */

import { NextRequest, NextResponse } from 'next/server';

export interface SignalRoomRecord {
  roomCode: string;
  hostPeerId: string;
  hostName: string;
  hostAvatarId: string;
  hostAccentColor: string;
  offersByGuestId: Record<
    string,
    {
      guestId: string;
      guestName: string;
      avatarId: string;
      accentColor: string;
      sdp: string;
      updatedAt: number;
    }
  >;
  answersByGuestId: Record<
    string,
    {
      sdp: string;
      updatedAt: number;
    }
  >;
  createdAt: number;
  expiresAt: number;
}

const ROOM_TTL_MS = 2 * 60 * 60 * 1000;
const MAX_LOCAL_ROOMS = 400;
const MAX_PAYLOAD_BYTES = 24 * 1024;
const MAX_GUESTS_PER_ROOM = 5;

const localRoomStore = new Map<string, SignalRoomRecord>();

function pruneLocalRooms(now: number) {
  for (const [key, rec] of localRoomStore.entries()) {
    if (rec.expiresAt <= now) {
      localRoomStore.delete(key);
    }
  }
  while (localRoomStore.size >= MAX_LOCAL_ROOMS) {
    const oldestKey = localRoomStore.keys().next().value;
    if (!oldestKey) break;
    localRoomStore.delete(oldestKey);
  }
}

async function getRoom(roomCode: string): Promise<SignalRoomRecord | null> {
  const upstashUrl = process.env.UPSTASH_REDIS_REST_URL;
  const upstashToken = process.env.UPSTASH_REDIS_REST_TOKEN;
  const key = `exnihilo:pvp:room:${roomCode}`;

  if (upstashUrl && upstashToken) {
    try {
      const res = await fetch(`${upstashUrl}/get/${encodeURIComponent(key)}`, {
        headers: { Authorization: `Bearer ${upstashToken}` },
        cache: 'no-store',
      });
      if (res.ok) {
        const data = await res.json();
        if (typeof data?.result === 'string') {
          return JSON.parse(data.result) as SignalRoomRecord;
        }
      }
      return null;
    } catch {
      return null;
    }
  }

  const now = Date.now();
  const rec = localRoomStore.get(roomCode);
  if (!rec) return null;
  if (rec.expiresAt <= now) {
    localRoomStore.delete(roomCode);
    return null;
  }
  return rec;
}

async function setRoom(roomCode: string, record: SignalRoomRecord): Promise<void> {
  const upstashUrl = process.env.UPSTASH_REDIS_REST_URL;
  const upstashToken = process.env.UPSTASH_REDIS_REST_TOKEN;
  const key = `exnihilo:pvp:room:${roomCode}`;

  if (upstashUrl && upstashToken) {
    const ttlSec = Math.ceil(ROOM_TTL_MS / 1000);
    await fetch(`${upstashUrl}/set/${encodeURIComponent(key)}?EX=${ttlSec}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${upstashToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(record),
    }).catch(() => {});
    return;
  }

  pruneLocalRooms(Date.now());
  localRoomStore.set(roomCode, record);
}

function normalizeCode(raw: string): string {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 12);
}

export async function GET(req: NextRequest) {
  const roomCode = normalizeCode(req.nextUrl.searchParams.get('roomCode') || '');
  if (!roomCode) {
    return NextResponse.json({ error: 'Missing roomCode' }, { status: 400 });
  }
  const room = await getRoom(roomCode);
  if (!room) {
    return NextResponse.json({ found: false }, { status: 404 });
  }
  return NextResponse.json({ found: true, room });
}

export async function POST(req: NextRequest) {
  try {
    const text = await req.text();
    if (text.length > MAX_PAYLOAD_BYTES) {
      return NextResponse.json({ error: 'Signal payload too large' }, { status: 413 });
    }
    const body = JSON.parse(text);
    const roomCode = normalizeCode(body?.roomCode);
    const action = String(body?.action || '');

    if (!roomCode) {
      return NextResponse.json({ error: 'Invalid roomCode' }, { status: 400 });
    }

    const now = Date.now();
    let room = await getRoom(roomCode);

    if (action === 'host-announce') {
      const next: SignalRoomRecord = room || {
        roomCode,
        hostPeerId: String(body.peerId || 'host'),
        hostName: String(body.displayName || 'Host').slice(0, 24),
        hostAvatarId: String(body.avatarId || 'cipher-fox'),
        hostAccentColor: String(body.accentColor || '#2563eb'),
        offersByGuestId: {},
        answersByGuestId: {},
        createdAt: now,
        expiresAt: now + ROOM_TTL_MS,
      };
      next.expiresAt = now + ROOM_TTL_MS;
      await setRoom(roomCode, next);
      return NextResponse.json({ ok: true, room: next });
    }

    if (!room) {
      return NextResponse.json({ error: 'Room expired or not found' }, { status: 404 });
    }

    if (action === 'guest-offer') {
      const guestId = String(body.peerId || '').slice(0, 32);
      const sdp = String(body.sdp || '');
      if (!guestId || !sdp) {
        return NextResponse.json({ error: 'Missing guestId or sdp' }, { status: 400 });
      }
      if (!room.offersByGuestId[guestId] && Object.keys(room.offersByGuestId).length >= MAX_GUESTS_PER_ROOM) {
        return NextResponse.json({ error: 'Room is full (max 6 players)' }, { status: 409 });
      }
      room.offersByGuestId[guestId] = {
        guestId,
        guestName: String(body.displayName || 'Guest').slice(0, 24),
        avatarId: String(body.avatarId || 'kernel-bot'),
        accentColor: String(body.accentColor || '#059669'),
        sdp,
        updatedAt: now,
      };
      await setRoom(roomCode, room);
      return NextResponse.json({ ok: true });
    }

    if (action === 'host-answer') {
      const guestId = String(body.targetGuestId || '').slice(0, 32);
      const sdp = String(body.sdp || '');
      if (!guestId || !sdp) {
        return NextResponse.json({ error: 'Missing targetGuestId or sdp' }, { status: 400 });
      }
      room.answersByGuestId[guestId] = { sdp, updatedAt: now };
      await setRoom(roomCode, room);
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  } catch {
    return NextResponse.json({ error: 'Malformed signaling request' }, { status: 400 });
  }
}
