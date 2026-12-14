import { io, type Socket } from 'socket.io-client';
import type { ClientToServerEvents, ServerToClientEvents } from '@hush/shared';

export type JamSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

let socket: JamSocket | null = null;

/** One shared connection, opened only when a Jam starts. */
export function getSocket(): JamSocket {
  socket ??= io({ autoConnect: false, transports: ['websocket', 'polling'], reconnectionDelay: 500, reconnectionDelayMax: 4000 });
  return socket;
}

export function connected(s: JamSocket): Promise<void> {
  if (s.connected) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const onConnect = () => {
      s.off('connect_error', onError);
      resolve();
    };
    const onError = (e: Error) => {
      s.off('connect', onConnect);
      reject(e);
    };
    s.once('connect', onConnect);
    s.once('connect_error', onError);
    s.connect();
  });
}
