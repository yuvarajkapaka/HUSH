import { motion } from 'motion/react';

interface Props<T extends string> {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  id: string;
}

export function Segmented<T extends string>({ options, value, onChange, id }: Props<T>) {
  return (
    <div role="tablist" className="flex gap-1.5">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            role="tab"
            type="button"
            aria-selected={active}
            onClick={() => onChange(o.value)}
            className={`relative rounded-full px-4 py-1.5 text-sm transition-colors duration-200 ${active ? 'text-bg' : 'text-muted'}`}
          >
            {active && (
              <motion.span
                layoutId={`seg-${id}`}
                className="absolute inset-0 rounded-full bg-text"
                transition={{ type: 'spring', stiffness: 500, damping: 38 }}
              />
            )}
            <span className="relative font-medium">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}
