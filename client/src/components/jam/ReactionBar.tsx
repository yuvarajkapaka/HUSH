import { motion } from 'motion/react';
import { REACTION_EMOJIS } from '@hush/shared';
import { useJam } from '../../stores/jamStore.ts';

export function ReactionBar() {
  return (
    <div className="flex justify-between px-5" role="group" aria-label="Send a reaction">
      {REACTION_EMOJIS.map((e) => (
        <motion.button
          key={e}
          type="button"
          whileTap={{ scale: 0.8 }}
          transition={{ type: 'spring', stiffness: 500, damping: 20 }}
          onClick={() => useJam.getState().react(e)}
          aria-label={`React ${e}`}
          className="grid h-11 w-11 place-items-center rounded-full bg-card text-[22px]"
        >
          {e}
        </motion.button>
      ))}
    </div>
  );
}
