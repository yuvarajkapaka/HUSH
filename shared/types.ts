/**
 * Types shared by the Hush client and server.
 * Everything that crosses the wire (HTTP JSON and Socket.IO events) is defined here.
 */

/* ------------------------------------------------------------------ */
/* Music                                                               */
/* ------------------------------------------------------------------ */

export interface Track {
  videoId: string;
  title: string;
  artist: string;
  album: string | null;
  thumbnailUrl: string;
  durationSec: number;
}

export interface ArtistResult {
  id: string;
  name: string;
  thumbnailUrl: string;
  subtitle: string | null;
}

export interface AlbumResult {
  id: string;
  title: string;
  artist: string;
  year: string | null;
  thumbnailUrl: string;
}

export type SearchType = 'songs' | 'artists' | 'albums';

export type SearchResponse =
  | { type: 'songs'; items: Track[] }
  | { type: 'artists'; items: ArtistResult[] }
  | { type: 'albums'; items: AlbumResult[] };

/** `opus` = WebM/Opus (format 251), `m4a` = AAC (format 140). Never MP3. */
export type AudioFormat = 'opus' | 'm4a';

export const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;

/* ------------------------------------------------------------------ */
/* Users & library                                                     */
/* ------------------------------------------------------------------ */

export interface User {
  id: string;
  name: string;
  avatarColor: string;
}

export interface PlaylistSummary {
  id: string;
  name: string;
  trackCount: number;
  coverUrls: string[];
  updatedAt: string;
}

export interface PlaylistDetail extends PlaylistSummary {
  tracks: Track[];
}

export interface HomeFeed {
  recentlyPlayed: Track[];
  quickPicks: Track[];
}

export interface HealthStatus {
  ok: boolean;
  ytdlp: { ok: boolean; version: string | null; error: string | null };
  deno: { ok: boolean; version: string | null };
  checkedAt: number;
}

export interface ApiError {
  error: string;
}

/* ------------------------------------------------------------------ */
/* Jam rooms                                                           */
/* ------------------------------------------------------------------ */

export type ControlMode = 'host' | 'everyone';

export interface RoomMember {
  userId: string;
  name: string;
  avatarColor: string;
  /** True while this member's audio element is actually producing sound. */
  isPlaying: boolean;
  online: boolean;
}

export interface QueueItem {
  /** Unique per queue entry (the same track can be queued twice). */
  id: string;
  track: Track;
  addedBy: string;
}

export interface ChatMessage {
  id: string;
  userId: string;
  name: string;
  avatarColor: string;
  text: string;
  at: number;
}

export interface Reaction {
  id: string;
  emoji: string;
  userId: string;
  name: string;
}

export interface RoomState {
  code: string;
  hostId: string;
  members: RoomMember[];
  controlMode: ControlMode;
  current: QueueItem | null;
  isPlaying: boolean;
  /** Server time (ms) when the current track's 0:00 would have played. Set while playing. */
  startedAt: number | null;
  /** Position (ms) where playback is paused. Set while paused. */
  pausedAtMs: number | null;
  queue: QueueItem[];
  chat: ChatMessage[];
  skipVotes: string[];
  /** Server clock when this snapshot was produced. */
  serverTime: number;
}

export const REACTION_EMOJIS = ['🔥', '❤️', '😂', '🙌', '😭', '🎶'] as const;
export const ROOM_CODE_RE = /^[A-Z]{6}$/;

/* ------------------------------------------------------------------ */
/* Socket events                                                       */
/* ------------------------------------------------------------------ */

export const EV = {
  // client -> server
  clockPing: 'clock:ping',
  roomCreate: 'room:create',
  roomJoin: 'room:join',
  roomLeave: 'room:leave',
  roomRequestState: 'room:requestState',
  roomSetControlMode: 'room:setControlMode',
  playerPlay: 'player:play',
  playerPause: 'player:pause',
  playerSeek: 'player:seek',
  playerSkip: 'player:skip',
  playerPrevious: 'player:previous',
  playerPlayNow: 'player:playNow',
  playerEnded: 'player:ended',
  memberPlaying: 'member:playing',
  queueAdd: 'queue:add',
  queueRemove: 'queue:remove',
  queueReorder: 'queue:reorder',
  voteSkip: 'vote:skip',
  chatSend: 'chat:send',
  reactionSend: 'reaction:send',
  // server -> client
  roomState: 'room:state',
  chatMessage: 'chat:message',
  reaction: 'reaction',
  roomError: 'room:error',
} as const;

export type Ack<T> = (res: { ok: true; data: T } | { ok: false; error: string }) => void;

export interface RoomJoinPayload {
  code: string;
  user: User;
}
export interface RoomCreatePayload {
  user: User;
}
export interface SeekPayload {
  positionMs: number;
}
export interface PlayPayload {
  /** Optional position to resume from; defaults to the paused position. */
  positionMs?: number;
}
export interface PlayNowPayload {
  track: Track;
}
export interface PlayerEndedPayload {
  itemId: string;
}
export interface MemberPlayingPayload {
  isPlaying: boolean;
}
export interface QueueAddPayload {
  track: Track;
}
export interface QueueRemovePayload {
  itemId: string;
}
export interface QueueReorderPayload {
  itemIds: string[];
}
export interface ChatSendPayload {
  text: string;
}
export interface ReactionSendPayload {
  emoji: string;
}
export interface ControlModePayload {
  mode: ControlMode;
}

export interface ClientToServerEvents {
  [EV.clockPing]: (clientSentAt: number, ack: (serverTime: number) => void) => void;
  [EV.roomCreate]: (p: RoomCreatePayload, ack: Ack<RoomState>) => void;
  [EV.roomJoin]: (p: RoomJoinPayload, ack: Ack<RoomState>) => void;
  [EV.roomLeave]: () => void;
  [EV.roomRequestState]: () => void;
  [EV.roomSetControlMode]: (p: ControlModePayload) => void;
  [EV.playerPlay]: (p: PlayPayload) => void;
  [EV.playerPause]: () => void;
  [EV.playerSeek]: (p: SeekPayload) => void;
  [EV.playerSkip]: () => void;
  [EV.playerPrevious]: () => void;
  [EV.playerPlayNow]: (p: PlayNowPayload) => void;
  [EV.playerEnded]: (p: PlayerEndedPayload) => void;
  [EV.memberPlaying]: (p: MemberPlayingPayload) => void;
  [EV.queueAdd]: (p: QueueAddPayload) => void;
  [EV.queueRemove]: (p: QueueRemovePayload) => void;
  [EV.queueReorder]: (p: QueueReorderPayload) => void;
  [EV.voteSkip]: () => void;
  [EV.chatSend]: (p: ChatSendPayload) => void;
  [EV.reactionSend]: (p: ReactionSendPayload) => void;
}

export interface ServerToClientEvents {
  [EV.roomState]: (state: RoomState) => void;
  [EV.chatMessage]: (msg: ChatMessage) => void;
  [EV.reaction]: (r: Reaction) => void;
  [EV.roomError]: (p: { message: string }) => void;
}
