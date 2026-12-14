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

/** Album art that fades in once loaded, over a quiet placeholder. */
export function Artwork({ url, alt = '', size = 544, className = '', rounded = 'rounded-[12px]' }: Props) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <div className={`relative overflow-hidden bg-card ${rounded} ${className}`}>
      {!failed && url ? (
        <img
          src={imgUrl(url, size)}
          alt={alt}
          draggable={false}
          loading="lazy"
          decoding="async"
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          className={`h-full w-full object-cover transition-opacity duration-300 ${loaded ? 'opacity-100' : 'opacity-0'}`}
        />
      ) : (
        <div className="grid h-full w-full place-items-center text-faint">
          <MusicIcon size={22} />
        </div>
      )}
    </div>
  );
}
