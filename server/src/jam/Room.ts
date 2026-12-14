import { randomUUID } from 'node:crypto';
import type { ChatMessage, ControlMode, QueueItem, RoomMember, RoomState, Track, User } from '@hush/shared';

/** Clients get this much warning before a play/seek takes effect, so everyone starts together. */
export const START_LEAD_MS = 500;
const CHAT_LIMIT = 50;
const HISTORY_LIMIT = 50;
/** Extra time after a song's nominal end before the server advances on its own. */
const END_SLACK_MS = 2000;

interface Member {
  user: User;
  sockets: Set<string>;
  isPlaying: boolean;
  joinedAt: number;
}

/** All state for one Jam room. Pure logic: the socket layer decides who may call what. */
export class Room {
  hostId: string;
  controlMode: ControlMode = 'host';
  current: QueueItem | null = null;
  isPlaying = false;
  startedAt: number | null = null;
  pausedAtMs: number | null = 0;
  queue: QueueItem[] = [];
  chat: ChatMessage[] = [];
  skipVotes = new Set<string>();
  private members = new Map<string, Member>();
  private history: QueueItem[] = [];
  private endTimer: ReturnType<typeof setTimeout> | null = null;
  emptySince: number | null = null;

  constructor(
    readonly code: string,
    host: User,
    /** Called whenever state changes in a way everyone should see. */
    private readonly onChange: (room: Room) => void,
    /** Called when a track becomes current or is queued, so audio can be fetched early. */
    private readonly onTrackSoon: (track: Track) => void,
  ) {
    this.hostId = host.id;
  }

  /* ---------------- membership ---------------- */

  addSocket(user: User, socketId: string): void {
    const m = this.members.get(user.id);
    if (m) {
      m.user = user;
      m.sockets.add(socketId);
    } else {
      this.members.set(user.id, { user, sockets: new Set([socketId]), isPlaying: false, joinedAt: Date.now() });
    }
    this.emptySince = null;
  }

  removeSocket(userId: string, socketId: string): void {
    const m = this.members.get(userId);
    if (!m) return;
    m.sockets.delete(socketId);
    if (m.sockets.size === 0) m.isPlaying = false;
  }

  /** Drops a member who has had no connection for a while (or left on purpose). */
  removeMemberIfGone(userId: string): void {
    const m = this.members.get(userId);
    if (!m || m.sockets.size > 0) return;
    this.members.delete(userId);
    this.skipVotes.delete(userId);
    if (this.hostId === userId) {
      // Hand the room to whoever has been here longest.
      const next = [...this.members.values()].sort((a, b) => a.joinedAt - b.joinedAt)[0];
      if (next) this.hostId = next.user.id;
    }
    if (this.members.size === 0) this.emptySince = Date.now();
    this.checkVotes();
  }

  isMember(userId: string): boolean {
    return this.members.has(userId);
  }

  memberName(userId: string): { name: string; avatarColor: string } {
    const u = this.members.get(userId)?.user;
    return { name: u?.name ?? 'Someone', avatarColor: u?.avatarColor ?? '#8A8A99' };
  }

  onlineCount(): number {
    return [...this.members.values()].filter((m) => m.sockets.size > 0).length;
  }

  canControl(userId: string): boolean {
    return this.controlMode === 'everyone' || userId === this.hostId;
  }

  setMemberPlaying(userId: string, playing: boolean): boolean {
    const m = this.members.get(userId);
    if (!m || m.isPlaying === playing) return false;
    m.isPlaying = playing;
    return true;
  }

  /* ---------------- playback ---------------- */

  positionMs(now = Date.now()): number {
    if (this.isPlaying && this.startedAt !== null) return Math.max(0, now - this.startedAt);
    return this.pausedAtMs ?? 0;
  }

  private durationMs(): number {
    return (this.current?.track.durationSec ?? 0) * 1000;
  }

  private startAt(positionMs: number): void {
    const pos = Math.max(0, Math.min(positionMs, Math.max(0, this.durationMs() - 1000)));
    this.isPlaying = true;
    this.startedAt = Date.now() + START_LEAD_MS - pos;
    this.pausedAtMs = null;
    this.scheduleEnd();
  }

  private scheduleEnd(): void {
    if (this.endTimer) clearTimeout(this.endTimer);
    this.endTimer = null;
    const d = this.durationMs();
    if (!this.isPlaying || this.startedAt === null || d <= 0) return;
    const wait = this.startedAt + d + END_SLACK_MS - Date.now();
    this.endTimer = setTimeout(() => this.advance(), Math.max(0, wait));
  }

  play(positionMs?: number): void {
    if (!this.current) {
      if (this.queue.length) this.advance();
      return;
    }
    this.startAt(positionMs ?? this.positionMs());
    this.changed();
  }

  pause(): void {
    if (!this.isPlaying) return;
    this.pausedAtMs = this.positionMs();
    this.isPlaying = false;
    this.startedAt = null;
    this.scheduleEnd();
    this.changed();
  }

  seek(positionMs: number): void {
    if (!this.current) return;
    if (this.isPlaying) this.startAt(positionMs);
    else this.pausedAtMs = Math.max(0, Math.min(positionMs, this.durationMs()));
    this.changed();
  }

  /** Moves to the next queued song (or stops when the queue is empty). */
  advance(): void {
    if (this.current) this.history = [...this.history, this.current].slice(-HISTORY_LIMIT);
    this.skipVotes.clear();
    this.current = this.queue.shift() ?? null;
    if (this.current) {
      this.onTrackSoon(this.current.track);
      this.startAt(0);
      const next = this.queue[0];
      if (next) this.onTrackSoon(next.track);
    } else {
      this.isPlaying = false;
      this.startedAt = null;
      this.pausedAtMs = 0;
      this.scheduleEnd();
    }
    this.changed();
  }

  previous(): void {
    if (this.positionMs() > 3000 || this.history.length === 0) {
      this.seek(0);
      return;
    }
    const prev = this.history.pop() as QueueItem;
    if (this.current) this.queue.unshift(this.current);
    this.current = prev;
    this.skipVotes.clear();
    this.startAt(0);
    this.changed();
  }

  /** A client reports its audio finished. Ignore early reports from drifting clients. */
  ended(itemId: string): void {
    if (!this.current || this.current.id !== itemId || !this.isPlaying) return;
    if (this.positionMs() < this.durationMs() - 5000) return;
    this.advance();
  }

  playNow(track: Track, addedBy: string): void {
    if (this.current) this.history = [...this.history, this.current].slice(-HISTORY_LIMIT);
    this.current = { id: randomUUID(), track, addedBy };
    this.skipVotes.clear();
    this.onTrackSoon(track);
    this.startAt(0);
    this.changed();
  }

  /* ---------------- queue ---------------- */

  enqueue(track: Track, addedBy: string): void {
    const item: QueueItem = { id: randomUUID(), track, addedBy };
    if (!this.current) {
      this.current = item;
      this.onTrackSoon(track);
      this.startAt(0);
    } else {
      this.queue.push(item);
      if (this.queue.length === 1) this.onTrackSoon(track);
    }
    this.changed();
  }

  removeFromQueue(itemId: string, byUserId: string): boolean {
    const item = this.queue.find((q) => q.id === itemId);
    if (!item || !(this.canControl(byUserId) || item.addedBy === byUserId)) return false;
    this.queue = this.queue.filter((q) => q.id !== itemId);
    this.changed();
    return true;
  }

  reorder(itemIds: string[]): boolean {
    if (itemIds.length !== this.queue.length) return false;
    const byId = new Map(this.queue.map((q) => [q.id, q]));
    const next = itemIds.map((id) => byId.get(id));
    if (next.some((q) => !q) || new Set(itemIds).size !== itemIds.length) return false;
    this.queue = next as QueueItem[];
    this.changed();
    return true;
  }

  /* ---------------- social ---------------- */

  voteSkip(userId: string): void {
    if (!this.current) return;
    this.skipVotes.add(userId);
    if (!this.checkVotes()) this.changed();
  }

  /** More than half of the people in the room → skip. */
  private checkVotes(): boolean {
    if (this.current && this.skipVotes.size > 0 && this.skipVotes.size > this.onlineCount() / 2) {
      this.advance();
      return true;
    }
    return false;
  }

  addChat(userId: string, text: string): ChatMessage {
    const { name, avatarColor } = this.memberName(userId);
    const msg: ChatMessage = { id: randomUUID(), userId, name, avatarColor, text, at: Date.now() };
    this.chat = [...this.chat, msg].slice(-CHAT_LIMIT);
    return msg;
  }

  setControlMode(mode: ControlMode): void {
    this.controlMode = mode;
    this.changed();
  }

  /* ---------------- output ---------------- */

  private changed(): void {
    this.onChange(this);
  }

  dispose(): void {
    if (this.endTimer) clearTimeout(this.endTimer);
  }

  snapshot(): RoomState {
    const members: RoomMember[] = [...this.members.values()]
      .sort((a, b) => a.joinedAt - b.joinedAt)
      .map((m) => ({
        userId: m.user.id,
        name: m.user.name,
        avatarColor: m.user.avatarColor,
        isPlaying: m.isPlaying,
        online: m.sockets.size > 0,
      }));
    return {
      code: this.code,
      hostId: this.hostId,
      members,
      controlMode: this.controlMode,
      current: this.current,
      isPlaying: this.isPlaying,
      startedAt: this.startedAt,
      pausedAtMs: this.isPlaying ? null : (this.pausedAtMs ?? 0),
      queue: this.queue,
      chat: this.chat,
      skipVotes: [...this.skipVotes],
      serverTime: Date.now(),
    };
  }
}
