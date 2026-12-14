import { goToInvite } from '../api/client.ts';
import { create } from 'zustand';
import { EV, type ChatMessage, type ControlMode, type Reaction, type RoomState, type Track } from '@hush/shared';
import { audioEngine } from '../audio/audioEngine.ts';
import { syncClock } from '../jam/clock.ts';
import { connected, getSocket } from '../jam/socket.ts';
import { SyncEngine } from '../jam/syncEngine.ts';
import { ensureResolved } from '../lib/resolve.ts';
import { setRemoteController, usePlayer, type QueueEntry } from './playerStore.ts';
import { useUi } from './uiStore.ts';
import { useUser } from './userStore.ts';

type Status = 'idle' | 'connecting' | 'joined' | 'reconnecting' | 'error';

interface JamState {
  status: Status;
  error: string | null;
  room: RoomState | null;
  offset: number;
  chat: ChatMessage[];
  reactions: Reaction[];
  needsGesture: boolean;

  create(): Promise<string | null>;
  join(code: string): Promise<boolean>;
  leave(): void;
  unlockAudio(): void;
  canControl(): boolean;
  sendChat(text: string): void;
  react(emoji: string): void;
  voteSkip(): void;
  setControlMode(mode: ControlMode): void;
}

const ROOM_KEY = 'hush:jam-room';

/** Remembered per tab, so a refresh drops you straight back into the same Jam. */
function rememberRoom(code: string | null): void {
  if (code) sessionStorage.setItem(ROOM_KEY, code);
  else sessionStorage.removeItem(ROOM_KEY);
}

export function rememberedRoom(): string | null {
  return sessionStorage.getItem(ROOM_KEY);
}

type JoinResult = { ok: true; data: RoomState } | { ok: false; error: string };

let engine: SyncEngine | null = null;
let listenersBound = false;

export const useJam = create<JamState>()((set, get) => {
  const socket = getSocket();
  const toast = (t: string) => useUi.getState().showToast(t);

  const setRoom = (room: RoomState) => {
    set({ room, chat: room.chat });
    engine?.apply(room);
  };

  const bindListeners = () => {
    if (listenersBound) return;
    listenersBound = true;
    socket.on(EV.roomState, (room) => {
      if (get().room && room.code === get().room?.code) setRoom(room);
    });
    socket.on(EV.chatMessage, (m) => set((s) => ({ chat: [...s.chat, m].slice(-50) })));
    socket.on(EV.reaction, (r) => {
      set((s) => ({ reactions: [...s.reactions, r].slice(-30) }));
      setTimeout(() => set((s) => ({ reactions: s.reactions.filter((x) => x.id !== r.id) })), 2600);
    });
    socket.on(EV.roomError, (e) => toast(e.message));
    socket.on('connect_error', (err) => {
      if (err.message === 'unauthorized') goToInvite();
    });
    socket.on('disconnect', () => {
      if (get().status === 'joined') set({ status: 'reconnecting' });
    });
    // After a reconnect: re-measure the clock, rejoin, and re-sync from fresh room state.
    socket.io.on('reconnect', () => {
      const code = get().room?.code;
      if (code && get().status === 'reconnecting') void enter(code, false);
    });
  };

  /** Joins (or rejoins) a room and starts syncing. */
  const enter = async (code: string, fresh: boolean): Promise<boolean> => {
    const user = useUser.getState().user;
    if (!user) return false;
    bindListeners();
    if (fresh) set({ status: 'connecting', error: null });
    try {
      await connected(socket);
      const offset = await syncClock(socket);
      set({ offset });
      const res = await new Promise<JoinResult>((resolve) => socket.emit(EV.roomJoin, { code, user }, resolve));
      if (!res.ok) {
        set({ status: 'error', error: res.error });
        rememberRoom(null);
        if (!fresh) teardown();
        return false;
      }
      startSync();
      set({ status: 'joined', error: null });
      setRoom(res.data);
      rememberRoom(code);
      return true;
    } catch {
      set({ status: 'error', error: "Couldn't reach the server" });
      return false;
    }
  };

  /** Your own queue while you're in a Jam, so Solo picks up where you left it. */
  let solo: { queue: QueueEntry[]; original: QueueEntry[]; index: number; position: number; duration: number } | null = null;

  const startSync = () => {
    if (engine) return;
    // Leaving solo playback: the room owns the audio now. Keep your own queue for later.
    const p = usePlayer.getState();
    solo = p.queue.length ? { queue: p.queue, original: p.original, index: p.index, position: audioEngine.currentTime || p.position, duration: p.duration } : null;
    audioEngine.pause();
    engine = new SyncEngine(socket, () => get().offset, (needed) => set({ needsGesture: needed }));
    engine.start();
    setRemoteController(controller);
  };

  const teardown = () => {
    engine?.stop();
    engine = null;
    setRemoteController(null);
    // Back to solo: your queue returns, paused where you left it.
    const saved = solo;
    solo = null;
    const track = saved?.queue[saved.index]?.track;
    if (saved && track) {
      usePlayer.setState({ ...saved, isPlaying: false, isBuffering: false, error: null, nowPlayingOpen: false });
      if (/^[A-Za-z0-9_-]{11}$/.test(track.videoId)) audioEngine.load(track.videoId, saved.position);
    } else {
      usePlayer.setState({ queue: [], original: [], index: 0, isPlaying: false, position: 0, duration: 0, nowPlayingOpen: false });
    }
    set({ room: null, status: 'idle', chat: [], reactions: [], needsGesture: false });
  };

  const guard = (): boolean => {
    if (get().canControl()) return true;
    toast('Only the host can control playback right now');
    return false;
  };

  /** Player controls are routed here while in a Jam; the server is the single source of truth. */
  const controller = {
    togglePlay() {
      const { room, needsGesture } = get();
      if (needsGesture) return get().unlockAudio();
      if (!room || !guard()) return;
      if (room.isPlaying) socket.emit(EV.playerPause);
      else socket.emit(EV.playerPlay, {});
    },
    next() {
      if (guard()) socket.emit(EV.playerSkip);
    },
    previous() {
      if (guard()) socket.emit(EV.playerPrevious);
    },
    seek(sec: number) {
      if (guard()) socket.emit(EV.playerSeek, { positionMs: Math.round(sec * 1000) });
    },
    /** In a Jam, picking a song adds it to the shared queue (it starts if nothing is playing). */
    playNow(track: Track) {
      controller.addToQueue(track);
    },
    addToQueue(track: Track) {
      void ensureResolved(track).then(
        (t) => {
          socket.emit(EV.queueAdd, { track: t });
          if (get().room?.current) toast(`Added “${t.title}” to the Jam`);
        },
        () => toast(`Couldn't find “${track.title}”`),
      );
    },
    reorder(uids: string[]) {
      if (guard()) socket.emit(EV.queueReorder, { itemIds: uids });
    },
    remove(uid: string) {
      socket.emit(EV.queueRemove, { itemId: uid });
    },
  };

  return {
    status: 'idle',
    error: null,
    room: null,
    offset: 0,
    chat: [],
    reactions: [],
    needsGesture: false,

    async create() {
      const user = useUser.getState().user;
      if (!user) return null;
      bindListeners();
      set({ status: 'connecting', error: null });
      try {
        await connected(socket);
        set({ offset: await syncClock(socket) });
        const res = await new Promise<JoinResult>((resolve) => socket.emit(EV.roomCreate, { user }, resolve));
        if (!res.ok) {
          set({ status: 'error', error: res.error });
          return null;
        }
        // Bring the song you were listening to into the room, so the music doesn't stop.
        const solo = usePlayer.getState();
        const carry = solo.isPlaying ? solo.queue[solo.index]?.track : undefined;
        startSync();
        set({ status: 'joined' });
        setRoom(res.data);
        rememberRoom(res.data.code);
        if (carry) socket.emit(EV.queueAdd, { track: carry });
        return res.data.code;
      } catch {
        set({ status: 'error', error: "Couldn't reach the server" });
        return null;
      }
    },

    async join(code) {
      const current = get().room;
      if (current?.code === code.toUpperCase() && get().status === 'joined') return true;
      if (current) get().leave();
      return enter(code.toUpperCase(), true);
    },

    leave() {
      socket.emit(EV.roomLeave);
      rememberRoom(null);
      teardown();
    },

    unlockAudio() {
      set({ needsGesture: false });
      engine?.unlock();
    },

    canControl() {
      const { room } = get();
      const me = useUser.getState().user?.id;
      return !!room && (room.controlMode === 'everyone' || room.hostId === me);
    },

    sendChat(text) {
      const t = text.trim();
      if (t) socket.emit(EV.chatSend, { text: t.slice(0, 300) });
    },
    react(emoji) {
      socket.emit(EV.reactionSend, { emoji });
    },
    voteSkip() {
      socket.emit(EV.voteSkip);
    },
    setControlMode(mode) {
      socket.emit(EV.roomSetControlMode, { mode });
    },
  };
});
