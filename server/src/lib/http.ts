import type { NextFunction, Request, Response } from 'express';
import { VIDEO_ID_RE } from '@hush/shared';

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    /** Machine-readable reason the client can act on, e.g. `spotify_unconfigured`. */
    public readonly code?: string,
  ) {
    super(message);
  }
}

/** Every videoId that reaches yt-dlp or the filesystem goes through this. */
export function assertVideoId(id: unknown): string {
  if (typeof id !== 'string' || !VIDEO_ID_RE.test(id)) throw new HttpError(400, 'Invalid video id');
  return id;
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  const known = err instanceof HttpError;
  const status = known ? err.status : 500;
  if (!known && status >= 500) console.error('[error]', err);
  if (res.headersSent) {
    res.end();
    return;
  }
  // Only messages we wrote ourselves reach the client; anything unexpected stays generic.
  res.status(status).json({ error: known ? err.message : 'Something went wrong', ...(known && err.code ? { code: err.code } : {}) });
}
