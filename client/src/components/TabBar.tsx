import { NavLink } from 'react-router-dom';
import { motion } from 'motion/react';
import { useJam } from '../stores/jamStore.ts';
import { HomeIcon, JamIcon, LibraryIcon, SearchIcon } from './icons.tsx';

const TABS = [
  { to: '/', label: 'Home', Icon: HomeIcon, end: true },
  { to: '/search', label: 'Search', Icon: SearchIcon, end: false },
  { to: '/library', label: 'Library', Icon: LibraryIcon, end: false },
  { to: '/jam', label: 'Jam', Icon: JamIcon, end: false },
];

export function TabBar() {
  const inJam = useJam((s) => s.room !== null);
  return (
    <nav
      aria-label="Main"
      className="flex h-[var(--tabbar-h)] items-stretch justify-around bg-bg/85 pb-[var(--safe-bottom)] backdrop-blur-xl"
      style={{ boxSizing: 'content-box' }}
    >
      {TABS.map(({ to, label, Icon, end }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          className={({ isActive }) =>
            `relative flex flex-1 flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors duration-200 ${isActive ? 'text-text' : 'text-muted'}`
          }
        >
          {({ isActive }) => (
            <>
              <motion.span
                className="relative"
                animate={{ scale: isActive ? 1 : 0.92 }}
                transition={{ type: 'spring', stiffness: 500, damping: 30 }}
              >
                <Icon size={23} />
                {to === '/jam' && inJam && <span className="absolute -top-0.5 -right-1 h-2 w-2 rounded-full bg-accent" aria-label="In a Jam" />}
              </motion.span>
              {label}
            </>
          )}
        </NavLink>
      ))}
    </nav>
  );
}
