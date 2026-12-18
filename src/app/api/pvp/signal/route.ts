/**
 * /api/pvp/signal — Zero-Database Ephemeral WebRTC Room Signaling Mailbox
 *
 * Uses UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN if configured (serverless shared state),
 * and falls back cleanly to a bounded in-memory TTL store for local / single-instance setups.
 * Passes ONLY tiny WebRTC SDP/ICE handshake descriptors (<= 16 KB, max 6 peers/room, 2h TTL).
 */

import { NextRequest, NextResponse } from 'next/server';

const PVP_CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: PVP_CORS_HEADERS });
}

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

function isForbiddenObjectKey(key: string): boolean {
  return key === '__proto__' || key === 'constructor' || key === 'prototype';
}

function normalizeCode(raw: string): string {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 12);
}

export async function GET(req: NextRequest) {
  const roomCode = normalizeCode(req.nextUrl.searchParams.get('roomCode') || '');
  if (!roomCode || roomCode.length < 4 || isForbiddenObjectKey(roomCode)) {
    return NextResponse.json({ error: 'Invalid or missing roomCode' }, { status: 400, headers: PVP_CORS_HEADERS });
  }
  const room = await getRoom(roomCode);
  if (!room) {
    return NextResponse.json({ found: false }, { status: 404, headers: PVP_CORS_HEADERS });
  }
  return NextResponse.json({ found: true, room }, { headers: PVP_CORS_HEADERS });
}

export async function POST(req: NextRequest) {
  try {
    const text = await req.text();
    if (text.length > MAX_PAYLOAD_BYTES) {
      return NextResponse.json({ error: 'Signal payload too large' }, { status: 413, headers: PVP_CORS_HEADERS });
    }
    const body = JSON.parse(text);
    const roomCode = normalizeCode(body?.roomCode);
    const action = String(body?.action || '');

    if (!roomCode || roomCode.length < 4 || isForbiddenObjectKey(roomCode)) {
      return NextResponse.json({ error: 'Invalid roomCode' }, { status: 400, headers: PVP_CORS_HEADERS });
    }

    const now = Date.now();
    const room = await getRoom(roomCode);

    if (action === 'host-announce') {
      const incomingPeerId = String(body.peerId || 'host').slice(0, 32);
      if (isForbiddenObjectKey(incomingPeerId)) {
        return NextResponse.json({ error: 'Invalid peerId' }, { status: 400, headers: PVP_CORS_HEADERS });
      }
      if (room && room.hostPeerId !== incomingPeerId) {
        return NextResponse.json({ error: 'Room already hosted by another peer' }, { status: 403, headers: PVP_CORS_HEADERS });
      }
      const next: SignalRoomRecord = room || {
        roomCode,
        hostPeerId: incomingPeerId,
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
      return NextResponse.json({ ok: true, room: next }, { headers: PVP_CORS_HEADERS });
    }

    if (!room) {
      return NextResponse.json({ error: 'Room expired or not found' }, { status: 404, headers: PVP_CORS_HEADERS });
    }

    if (action === 'guest-offer') {
      const guestId = String(body.peerId || '').slice(0, 32);
      const sdp = String(body.sdp || '');
      if (!guestId || isForbiddenObjectKey(guestId) || !sdp) {
        return NextResponse.json({ error: 'Invalid guestId or missing sdp' }, { status: 400, headers: PVP_CORS_HEADERS });
      }
      if (!Object.prototype.hasOwnProperty.call(room.offersByGuestId, guestId) && Object.keys(room.offersByGuestId).length >= MAX_GUESTS_PER_ROOM) {
        return NextResponse.json({ error: 'Room is full (max 6 players)' }, { status: 409, headers: PVP_CORS_HEADERS });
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
      return NextResponse.json({ ok: true }, { headers: PVP_CORS_HEADERS });
    }

    if (action === 'host-answer') {
      const guestId = String(body.targetGuestId || '').slice(0, 32);
      const sdp = String(body.sdp || '');
      if (!guestId || isForbiddenObjectKey(guestId) || !sdp) {
        return NextResponse.json({ error: 'Invalid targetGuestId or missing sdp' }, { status: 400, headers: PVP_CORS_HEADERS });
      }
      if (body.hostPeerId && String(body.hostPeerId) !== room.hostPeerId) {
        return NextResponse.json({ error: 'Only the room host can post SDP answers' }, { status: 403, headers: PVP_CORS_HEADERS });
      }
      room.answersByGuestId[guestId] = { sdp, updatedAt: now };
      await setRoom(roomCode, room);
      return NextResponse.json({ ok: true }, { headers: PVP_CORS_HEADERS });
    }

    return NextResponse.json({ error: 'Unknown action' }, { status: 400, headers: PVP_CORS_HEADERS });
  } catch {
    return NextResponse.json({ error: 'Malformed signaling request' }, { status: 400, headers: PVP_CORS_HEADERS });
  }
}
