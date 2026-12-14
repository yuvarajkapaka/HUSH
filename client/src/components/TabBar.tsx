import { NavLink } from 'react-router-dom';
import { motion } from 'motion/react';
import { HomeIcon, JamIcon, LibraryIcon, SearchIcon } from './icons.tsx';

const TABS = [
  { to: '/', label: 'Home', Icon: HomeIcon, end: true },
  { to: '/search', label: 'Search', Icon: SearchIcon, end: false },
  { to: '/library', label: 'Library', Icon: LibraryIcon, end: false },
  { to: '/jam', label: 'Jam', Icon: JamIcon, end: false },
];

export function TabBar() {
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
              <motion.span animate={{ scale: isActive ? 1 : 0.92 }} transition={{ type: 'spring', stiffness: 500, damping: 30 }}>
                <Icon size={23} />
              </motion.span>
              {label}
            </>
          )}
        </NavLink>
      ))}
    </nav>
  );
}
