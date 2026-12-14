import type http from 'node:http';
import { Server, type Socket } from 'socket.io';
import {
  EV,
  REACTION_EMOJIS,
  ROOM_CODE_RE,
  type Ack,
  type ClientToServerEvents,
  type RoomState,
  type ServerToClientEvents,
  type Track,
} from '@hush/shared';
import { randomUUID } from 'node:crypto';
import { parseTrack, parseUser } from '../lib/validate.ts';
import { cache } from '../services.ts';
import { Room } from './Room.ts';

/** A room closes this long after its last person leaves. */
const EMPTY_ROOM_TTL_MS = 10 * 60_000;
/** A dropped connection keeps its seat this long, so reconnects and refreshes are seamless. */
const RECONNECT_GRACE_MS = 20_000;
const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

interface SocketData {
  userId?: string;
  code?: string;
  /** Simple per-socket rate limiting for chat and reactions. */
  bucket: { tokens: number; at: number };
}

type HushSocket = Socket<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;
type HushServer = Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;

const rooms = new Map<string, Room>();
const leaveTimers = new Map<string, ReturnType<typeof setTimeout>>();

function newCode(): string {
  for (;;) {
    let code = '';
    for (let i = 0; i < 6; i++) code += CODE_LETTERS[Math.floor(Math.random() * CODE_LETTERS.length)];
    if (!rooms.has(code)) return code;
  }
}

function allow(socket: HushSocket, cost = 1): boolean {
  const b = socket.data.bucket;
  const now = Date.now();
  // 6 actions, refilling one every 800 ms.
  b.tokens = Math.min(6, b.tokens + (now - b.at) / 800);
  b.at = now;
  if (b.tokens < cost) return false;
  b.tokens -= cost;
  return true;
}

function fail<T>(ack: Ack<T> | undefined, error: string): void {
  if (typeof ack === 'function') ack({ ok: false, error });
}

export function attachJam(server: http.Server, opts: { authorize?: (cookieHeader: string | undefined) => boolean } = {}): HushServer {
  const authorize = opts.authorize;
  const io: HushServer = new Server(server, {
    serveClient: false,
    // Refuse locked-out browsers at the transport handshake, before a session exists.
    ...(authorize ? { allowRequest: (req, done) => done(null, authorize(req.headers.cookie)) } : {}),
    pingInterval: 10_000,
    pingTimeout: 8_000,
    maxHttpBufferSize: 64 * 1024,
  });

  if (authorize) {
    io.use((socket, next) => {
      if (authorize(socket.handshake.headers.cookie)) next();
      else next(new Error('unauthorized'));
    });
  }

  const broadcast = (room: Room) => io.to(room.code).emit(EV.roomState, room.snapshot());
  const prefetch = (track: Track) => {
    try {
      cache.prefetch(track.videoId, 'opus');
    } catch {
      /* invalid ids never reach here; ignore cache errors */
    }
  };

  // Close rooms that have been empty for too long.
  setInterval(() => {
    const now = Date.now();
    for (const [code, room] of rooms) {
      if (room.emptySince !== null && now - room.emptySince > EMPTY_ROOM_TTL_MS) {
        room.dispose();
        rooms.delete(code);
        console.log(`[jam] closed empty room ${code}`);
      }
    }
  }, 30_000).unref();

  io.on('connection', (socket: HushSocket) => {
    socket.data.bucket = { tokens: 6, at: Date.now() };

    const roomOf = (): Room | null => {
      const code = socket.data.code;
      const userId = socket.data.userId;
      if (!code || !userId) return null;
      const room = rooms.get(code);
      return room?.isMember(userId) ? room : null;
    };

    /** Runs a playback/queue change only if this person is allowed to control the room. */
    const control = (fn: (room: Room) => void) => {
      const room = roomOf();
      if (!room) return;
      if (!room.canControl(socket.data.userId as string)) {
        socket.emit(EV.roomError, { message: 'Only the host can control playback right now' });
        return;
      }
      fn(room);
    };

    const enter = (room: Room, userRaw: unknown, ack: Ack<RoomState>) => {
      const user = parseUser(userRaw);
      // One room per socket: leave any previous one first.
      leaveCurrent(false);
      const timerKey = `${room.code}:${user.id}`;
      clearTimeout(leaveTimers.get(timerKey));
      leaveTimers.delete(timerKey);
      socket.data.userId = user.id;
      socket.data.code = room.code;
      room.addSocket(user, socket.id);
      void socket.join(room.code);
      ack({ ok: true, data: room.snapshot() });
      socket.to(room.code).emit(EV.roomState, room.snapshot());
    };

    const leaveCurrent = (immediately: boolean) => {
      const room = roomOf();
      const userId = socket.data.userId;
      if (!room || !userId) return;
      room.removeSocket(userId, socket.id);
      void socket.leave(room.code);
      socket.data.code = undefined;
      const timerKey = `${room.code}:${userId}`;
      const drop = () => {
        leaveTimers.delete(timerKey);
        room.removeMemberIfGone(userId);
        broadcast(room);
      };
      if (immediately) drop();
      else {
        clearTimeout(leaveTimers.get(timerKey));
        leaveTimers.set(timerKey, setTimeout(drop, RECONNECT_GRACE_MS));
        broadcast(room);
      }
    };

    /* ---------------- clock ---------------- */

    socket.on(EV.clockPing, (_clientSentAt, ack) => {
      if (typeof ack === 'function') ack(Date.now());
    });

    /* ---------------- rooms ---------------- */

    socket.on(EV.roomCreate, (p, ack) => {
      try {
        const user = parseUser(p?.user);
        const room = new Room(newCode(), user, broadcast, prefetch);
        rooms.set(room.code, room);
        console.log(`[jam] ${user.name} opened room ${room.code}`);
        enter(room, user, ack);
      } catch (e) {
        fail(ack, e instanceof Error ? e.message : 'Could not create room');
      }
    });

    socket.on(EV.roomJoin, (p, ack) => {
      try {
        const code = String(p?.code ?? '').toUpperCase();
        if (!ROOM_CODE_RE.test(code)) return fail(ack, 'That code doesn’t look right');
        const room = rooms.get(code);
        if (!room) return fail(ack, 'This Jam has ended or doesn’t exist');
        enter(room, p.user, ack);
      } catch (e) {
        fail(ack, e instanceof Error ? e.message : 'Could not join');
      }
    });

    socket.on(EV.roomLeave, () => leaveCurrent(true));

    socket.on(EV.roomRequestState, () => {
      const room = roomOf();
      if (room) socket.emit(EV.roomState, room.snapshot());
    });

    socket.on(EV.roomSetControlMode, (p) => {
      const room = roomOf();
      if (!room || room.hostId !== socket.data.userId) return;
      if (p?.mode === 'host' || p?.mode === 'everyone') room.setControlMode(p.mode);
    });

    /* ---------------- playback (always via the server) ---------------- */

    const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

    socket.on(EV.playerPlay, (p) => control((r) => r.play(num(p?.positionMs))));
    socket.on(EV.playerPause, () => control((r) => r.pause()));
    socket.on(EV.playerSeek, (p) => {
      const pos = num(p?.positionMs);
      if (pos !== undefined) control((r) => r.seek(pos));
    });
    socket.on(EV.playerSkip, () => control((r) => r.advance()));
    socket.on(EV.playerPrevious, () => control((r) => r.previous()));
    socket.on(EV.playerPlayNow, (p) => {
      try {
        const track = parseTrack(p?.track);
        control((r) => r.playNow(track, socket.data.userId as string));
      } catch {
        /* ignore malformed tracks */
      }
    });
    socket.on(EV.playerEnded, (p) => {
      const room = roomOf();
      if (room && typeof p?.itemId === 'string') room.ended(p.itemId);
    });
    socket.on(EV.memberPlaying, (p) => {
      const room = roomOf();
      if (room && room.setMemberPlaying(socket.data.userId as string, p?.isPlaying === true)) broadcast(room);
    });

    /* ---------------- queue ---------------- */

    socket.on(EV.queueAdd, (p) => {
      const room = roomOf();
      if (!room || !allow(socket)) return;
      try {
        room.enqueue(parseTrack(p?.track), socket.data.userId as string);
      } catch {
        /* ignore malformed tracks */
      }
    });
    socket.on(EV.queueRemove, (p) => {
      const room = roomOf();
      if (room && typeof p?.itemId === 'string') room.removeFromQueue(p.itemId, socket.data.userId as string);
    });
    socket.on(EV.queueReorder, (p) => {
      if (!Array.isArray(p?.itemIds) || !p.itemIds.every((x) => typeof x === 'string')) return;
      control((r) => {
        if (!r.reorder(p.itemIds)) socket.emit(EV.roomState, r.snapshot());
      });
    });

    /* ---------------- social ---------------- */

    socket.on(EV.voteSkip, () => {
      const room = roomOf();
      if (room) room.voteSkip(socket.data.userId as string);
    });

    socket.on(EV.chatSend, (p) => {
      const room = roomOf();
      const text = typeof p?.text === 'string' ? p.text.trim().slice(0, 300) : '';
      if (!room || !text || !allow(socket)) return;
      io.to(room.code).emit(EV.chatMessage, room.addChat(socket.data.userId as string, text));
    });

    socket.on(EV.reactionSend, (p) => {
      const room = roomOf();
      const emoji = String(p?.emoji ?? '');
      if (!room || !(REACTION_EMOJIS as readonly string[]).includes(emoji) || !allow(socket, 0.5)) return;
      const { name } = room.memberName(socket.data.userId as string);
      io.to(room.code).emit(EV.reaction, { id: randomUUID(), emoji, userId: socket.data.userId as string, name });
    });

    socket.on('disconnect', () => leaveCurrent(false));
  });

  return io;
}
