/** Tiny equaliser shown on the row of the song that's playing. CSS-only, transform-based. */
export function NowPlayingBars({ playing }: { playing: boolean }) {
  return (
    <span className="flex h-3.5 items-end gap-[2px]" aria-label={playing ? 'Playing' : 'Paused'}>
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="eq-bar h-full w-[3px] origin-bottom rounded-full bg-accent"
          style={{ animationDelay: `${i * -0.35}s`, animationPlayState: playing ? 'running' : 'paused' }}
        />
      ))}
    </span>
  );
}
