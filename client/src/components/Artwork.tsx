import { useState } from 'react';
import { imgUrl } from '../api/client.ts';
import { MusicIcon } from './icons.tsx';

interface Props {
  url: string;
  alt?: string;
  size?: number;
  className?: string;
  rounded?: string;
}

/**
 * Album art that comes into focus once loaded. When the cover changes (next song), the old one stays
 * underneath until the new one has loaded, then the new one dissolves in over it: no blank flash,
 * no pop. Big covers also sharpen from a slight blur; small list thumbnails only fade, because blur
 * on dozens of rows at once is heavy for cheap phones. Reduced motion: an instant swap (index.css).
 */
export function Artwork({ url, alt = '', size = 544, className = '', rounded = 'rounded-[12px]' }: Props) {
  const src = url ? imgUrl(url, size) : '';
  const [current, setCurrent] = useState(src);
  const [previous, setPrevious] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  // A new cover: keep the one on screen as a backdrop (only if it had actually appeared).
  if (src !== current) {
    setPrevious(loaded && !failed ? current : previous);
    setCurrent(src);
    setLoaded(false);
    setFailed(false);
  }

  const big = size >= 300;
  const settle = () => setPrevious(null);

  return (
    <div className={`relative overflow-hidden bg-card ${rounded} ${className}`}>
      {previous && <img src={previous} alt="" aria-hidden="true" draggable={false} className="absolute inset-0 h-full w-full object-cover" />}
      {current && !failed ? (
        <img
          key={current}
          src={current}
          alt={alt}
          draggable={false}
          loading="lazy"
          decoding="async"
          onLoad={() => setLoaded(true)}
          onError={() => {
            setFailed(true);
            settle();
          }}
          onTransitionEnd={(e) => e.propertyName === 'opacity' && loaded && settle()}
          className={`art-img relative h-full w-full object-cover transition-[opacity,filter,transform] duration-[450ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
            loaded ? 'scale-100 opacity-100 blur-0' : `opacity-0 ${big ? 'scale-[1.03] blur-[8px]' : ''}`
          }`}
        />
      ) : (
        <div className="grid h-full w-full place-items-center text-faint">
          <MusicIcon size={22} />
        </div>
      )}
    </div>
  );
}
