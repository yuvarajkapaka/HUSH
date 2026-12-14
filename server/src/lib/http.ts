import type { NextFunction, Request, Response } from 'express';
import { VIDEO_ID_RE } from '@hush/shared';

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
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
  const status = err instanceof HttpError ? err.status : 500;
  const message = err instanceof Error ? err.message : 'Something went wrong';
  if (status >= 500) console.error('[error]', err);
  if (res.headersSent) {
    res.end();
    return;
  }
  res.status(status).json({ error: status >= 500 ? 'Something went wrong' : message });
}
