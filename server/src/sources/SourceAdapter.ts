import type { AlbumResult, ArtistResult, AudioFormat, SearchType, Track } from '@hush/shared';

export interface AudioInfo {
  formatId: string;
  /** Container extension as produced by the source, e.g. `webm` or `m4a`. */
  ext: string;
  mimeType: string;
  /** Exact size in bytes when known up front; null when only known at the end. */
  size: number | null;
}

/** A running download of one track's audio into a file. */
export interface AudioDownload {
  /** Resolves just before bytes start arriving. */
  readonly info: Promise<AudioInfo>;
  /** Resolves when the file is complete; rejects on failure. */
  readonly done: Promise<void>;
  onProgress(cb: (downloadedBytes: number) => void): void;
  abort(): void;
}

export type SearchResults =
  | { type: 'songs'; items: Track[] }
  | { type: 'artists'; items: ArtistResult[] }
  | { type: 'albums'; items: AlbumResult[] };

export interface SourceAdapter {
  search(query: string, type: SearchType): Promise<SearchResults>;
  getTrack(id: string): Promise<Track>;
  getUpNext(id: string): Promise<Track[]>;
  getAlbum(id: string): Promise<{ album: AlbumResult; tracks: Track[] }>;
  /** Starts downloading audio for `id` into `destFile`, preferring `format`. */
  getAudioStream(id: string, format: AudioFormat, destFile: string): AudioDownload;
}
