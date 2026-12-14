import { Artwork } from './Artwork.tsx';
import { HeartFilledIcon, MusicIcon } from './icons.tsx';

/** Playlist cover: a 2×2 collage when there are 4+ songs, otherwise the first cover. */
export function Cover({ urls, className = '', liked = false }: { urls: string[]; className?: string; liked?: boolean }) {
  if (liked) {
    return (
      <div className={`grid place-items-center rounded-[16px] text-bg ${className}`} style={{ background: 'linear-gradient(135deg, var(--accent), #6d5bd0)' }}>
        <HeartFilledIcon size={28} />
      </div>
    );
  }
  const valid = urls.filter(Boolean);
  if (valid.length >= 4) {
    return (
      <div className={`grid grid-cols-2 overflow-hidden rounded-[16px] ${className}`}>
        {valid.slice(0, 4).map((u, i) => (
          <Artwork key={i} url={u} size={240} className="aspect-square h-full w-full" rounded="rounded-none" />
        ))}
      </div>
    );
  }
  if (valid[0]) return <Artwork url={valid[0]} size={300} className={className} rounded="rounded-[16px]" />;
  return (
    <div className={`grid place-items-center rounded-[16px] bg-card-hi text-faint ${className}`}>
      <MusicIcon size={26} />
    </div>
  );
}
