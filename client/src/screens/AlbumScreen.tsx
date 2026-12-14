import { useParams } from 'react-router-dom';
import { api } from '../api/client.ts';
import { Artwork } from '../components/Artwork.tsx';
import { EmptyState } from '../components/EmptyState.tsx';
import { TrackListPage } from '../components/TrackListPage.tsx';
import { useAsync } from '../lib/useAsync.ts';

export function AlbumScreen() {
  const { id = '' } = useParams();
  const res = useAsync(() => api.album(id), [id]);
  const album = res.data?.album;
  return (
    <TrackListPage
      title={album?.title ?? (res.status === 'error' ? 'Album unavailable' : ' ')}
      subtitle={album ? [album.artist, album.year].filter(Boolean).join(' · ') : ''}
      cover={<Artwork url={album?.thumbnailUrl ?? ''} className="aspect-square w-full" rounded="rounded-[16px]" />}
      tracks={res.status === 'error' ? [] : (res.data?.tracks ?? null)}
      empty={<EmptyState title="Couldn't load this album" body="Try again in a moment." />}
    />
  );
}
