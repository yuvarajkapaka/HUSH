import { Link } from 'react-router-dom';
import { Cover } from '../components/Cover.tsx';
import { EmptyState } from '../components/EmptyState.tsx';
import { HeartIcon } from '../components/icons.tsx';
import { TrackListPage } from '../components/TrackListPage.tsx';
import { useLibrary } from '../stores/libraryStore.ts';

export function LikedScreen() {
  const liked = useLibrary((s) => s.liked);
  const loaded = useLibrary((s) => s.loaded);
  return (
    <TrackListPage
      title="Liked songs"
      subtitle={`${liked.length} ${liked.length === 1 ? 'song' : 'songs'}`}
      cover={<Cover urls={[]} liked className="aspect-square w-full" />}
      tracks={loaded ? liked : null}
      empty={
        <EmptyState
          icon={<HeartIcon />}
          title="Songs you like live here"
          body="Tap the heart on any song to save it."
          action={
            <Link to="/search" className="rounded-full bg-text px-5 py-2.5 text-[14px] font-semibold text-bg">
              Find something
            </Link>
          }
        />
      }
    />
  );
}
