/**
 * Types shared by the Hush client and server.
 * Everything that crosses the wire (HTTP JSON and Socket.IO events) is defined here.
 */

/* ------------------------------------------------------------------ */
/* Music                                                               */
/* ------------------------------------------------------------------ */

export const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
export const SPOTIFY_ID_RE = /^[A-Za-z0-9]{22}$/;

export interface Track {
  /**
   * YouTube video id that the audio streams from. Empty ('') for a Spotify search result
   * that hasn't been matched to YouTube yet: call POST /api/resolve before playing it.
   */
  videoId: string;
  title: string;
  artist: string;
  album: string | null;
  thumbnailUrl: string;
  durationSec: number;
  /** Set when the song came from Spotify's catalogue. */
  spotifyId?: string | null;
  /** International Standard Recording Code; the most reliable key for finding the same recording. */
  isrc?: string | null;
}

/** True once the track has a YouTube audio source. */
export const isResolved = (t: Track): boolean => VIDEO_ID_RE.test(t.videoId);

/** Same song? Compares the YouTube id when both have one, else the Spotify id. */
export const sameTrack = (a: Track, b: Track): boolean =>
  (a.videoId !== '' && a.videoId === b.videoId) || (!!a.spotifyId && a.spotifyId === b.spotifyId);

/** Stable identity for lists and comparisons, whether or not the track is resolved yet. */
export const trackKey = (t: Track): string => (t.videoId ? t.videoId : `sp:${t.spotifyId ?? t.title}`);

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

/* ------------------------------------------------------------------ */
/* Users & library                                                     */
/* ------------------------------------------------------------------ */

export interface User {
  id: string;
  name: string;
  avatarColor: string;
  /** Has a PIN, so this account can be logged into from another device. */
  hasPin?: boolean;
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

export interface LyricLine {
  timeMs: number;
  text: string;
}

export interface Lyrics {
  /** Time-stamped lines when available (karaoke-style); otherwise null. */
  synced: LyricLine[] | null;
  plain: string | null;
  instrumental: boolean;
}

export interface HomeFeed {
  recentlyPlayed: Track[];
  quickPicks: Track[];
}

/** One play in your listening history. */
export interface HistoryEntry {
  id: string;
  /** ISO time the song started. */
  playedAt: string;
  track: Track;
}

export interface HistoryPage {
  items: HistoryEntry[];
  /** Pass as `before` for the next (older) page; null when there's nothing older. */
  nextBefore: string | null;
}

export interface ArtistStat {
  name: string;
  plays: number;
  /** Cover of the artist's most recent play, used as their picture. */
  thumbnailUrl: string;
}

export interface Profile {
  user: { id: string; name: string; avatarColor: string; createdAt: string; hasPin: boolean };
  stats: {
    plays: number;
    /** Music actually heard, measured while it plays (see client/src/lib/listening.ts). */
    minutes: number;
    songs: number;
    artists: number;
    liked: number;
    playlists: number;
  };
  topArtists: ArtistStat[];
  topTracks: { track: Track; plays: number }[];
}

/** Spotify when it works; YouTube Music while it doesn't (no keys, no Premium, outage). */
export type CatalogueSource = 'spotify' | 'youtube';

export interface ImportJob {
  id: string;
  status: 'running' | 'done' | 'error';
  name: string;
  total: number;
  processed: number;
  matched: number;
  playlistId: string | null;
  error: string | null;
}

export interface HealthStatus {
  ok: boolean;
  /** Which catalogue search is using right now. */
  catalogue: CatalogueSource;
  spotify: { configured: boolean; ok: boolean; error: string | null };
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
