import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, type Variants } from 'motion/react';
import { EASE_IN, EASE_OUT, springLively } from '../../lib/motion.ts';
import { CheckIcon, CopyIcon } from '../icons.tsx';

// Each letter comes into focus in turn: a rare moment (once per Jam), so it can be a little expressive.
const letters: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.055, delayChildren: 0.08 } },
};
const letter: Variants = {
  hidden: { opacity: 0, y: 10, scale: 0.92, filter: 'blur(6px)' },
  show: { opacity: 1, y: 0, scale: 1, filter: 'blur(0px)', transition: springLively },
};
const swap = {
  initial: { opacity: 0, scale: 0.8, filter: 'blur(4px)' },
  animate: { opacity: 1, scale: 1, filter: 'blur(0px)', transition: { duration: 0.2, ease: EASE_OUT } },
  exit: { opacity: 0, scale: 0.8, filter: 'blur(4px)', transition: { duration: 0.12, ease: EASE_IN } },
};

/** The six-letter room code, big enough to read across a room. Tap to copy. */
export function JamCode({ code, size = 'lg' }: { code: string; size?: 'lg' | 'md' }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1600);
    } catch {
      /* clipboard blocked (plain http): the code is on screen anyway */
    }
  };

  const box = size === 'lg' ? 'h-14 w-11 text-[30px] rounded-[14px]' : 'h-11 w-9 text-[22px] rounded-[11px]';
  return (
    <button
      type="button"
      onClick={copy}
      aria-label={`Jam code ${code.split('').join(' ')}. ${copied ? 'Copied' : 'Tap to copy'}`}
      className="press group flex flex-col items-center gap-2"
    >
      <motion.span variants={letters} initial="hidden" animate="show" className="flex gap-1.5" aria-hidden="true">
        {code.split('').map((ch, i) => (
          <motion.span
            key={`${code}-${i}`}
            variants={letter}
            className={`grid place-items-center bg-white/[0.07] font-display font-semibold text-text shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)] ${box}`}
          >
            {ch}
          </motion.span>
        ))}
      </motion.span>
      <span className="relative flex h-5 items-center gap-1.5 text-[13px] text-muted" aria-hidden="true">
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.span key={copied ? 'done' : 'copy'} {...swap} className={`flex items-center gap-1.5 ${copied ? 'text-accent' : ''}`}>
            {copied ? <CheckIcon size={15} /> : <CopyIcon size={15} />}
            {copied ? 'Copied' : 'Tap to copy'}
          </motion.span>
        </AnimatePresence>
      </span>
    </button>
  );
}
