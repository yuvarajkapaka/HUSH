import { ModeSwitch } from '../ModeSwitch.tsx';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { motion } from 'motion/react';
import { springQuick, staggerList, listItem } from '../../lib/motion.ts';
import { useJam } from '../../stores/jamStore.ts';
import { useLibrary } from '../../stores/libraryStore.ts';
import { useUser } from '../../stores/userStore.ts';
import { Avatar } from '../Avatar.tsx';
import { DownloadedIcon, HeartFilledIcon, HistoryIcon, HomeIcon, JamIcon, LibraryIcon, MusicIcon, SearchIcon } from '../icons.tsx';

const NAV = [
  { to: '/', label: 'Home', Icon: HomeIcon, end: true },
  { to: '/search', label: 'Search', Icon: SearchIcon, end: false },
  { to: '/library', label: 'Library', Icon: LibraryIcon, end: true },
  { to: '/jam', label: 'Jam', Icon: JamIcon, end: false },
];

/** Desktop navigation: sections, your playlists, and your account. */
export function Sidebar() {
  const user = useUser((s) => s.user);
  const playlists = useLibrary((s) => s.playlists);
  const inJam = useJam((s) => s.room !== null);
  const { pathname } = useLocation();
  const navigate = useNavigate();

  return (
    <aside className="flex w-[252px] shrink-0 flex-col gap-1 px-3 pt-6 pb-3" aria-label="Sidebar">
      <div className="mb-5 flex items-center gap-2.5 px-3">
        <img src="/icon.svg" alt="" className="h-8 w-8" />
        <span className="font-display text-[22px] font-semibold tracking-tight">Hush</span>
      </div>
      <ModeSwitch id="side" className="mx-1 mb-4" />

      <nav aria-label="Main" className="flex flex-col gap-0.5">
        {NAV.map(({ to, label, Icon, end }) => (
          <NavLink key={to} to={to} end={end} className="relative">
            {({ isActive }) => (
              <span className={`relative flex h-11 items-center gap-3.5 rounded-[12px] px-3 text-[15px] font-medium transition-colors duration-200 ${isActive ? 'text-text' : 'text-muted hover:text-text'}`}>
                {isActive && <motion.span layoutId="side-pill" className="absolute inset-0 rounded-[12px] bg-white/[0.08]" transition={springQuick} />}
                <Icon size={22} className="relative" />
                <span className="relative">{label}</span>
                {to === '/jam' && inJam && <span className="relative ml-auto h-2 w-2 rounded-full bg-accent" aria-label="In a Jam" />}
              </span>
            )}
          </NavLink>
        ))}
      </nav>

      <div className="mt-6 mb-2 px-3 text-[12px] font-semibold tracking-wider text-faint uppercase">Your music</div>
      <motion.ul variants={staggerList} initial="hidden" animate="show" className="no-scrollbar flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto">
        <SideLink to="/library/liked" active={pathname === '/library/liked'} icon={<HeartFilledIcon size={16} />} tint label="Liked songs" />
        <SideLink to="/history" active={pathname === '/history'} icon={<HistoryIcon size={16} />} label="History" />
        <SideLink to="/library/downloads" active={pathname === '/library/downloads'} icon={<DownloadedIcon size={16} />} label="Downloads" />
        {playlists.map((p) => (
          <SideLink key={p.id} to={`/playlist/${p.id}`} active={pathname === `/playlist/${p.id}`} icon={<MusicIcon size={16} />} label={p.name} />
        ))}
      </motion.ul>

      {user && (
        <button
          type="button"
          onClick={() => navigate('/profile')}
          className="press mt-2 flex items-center gap-3 rounded-[14px] px-3 py-2.5 text-left transition-colors hover:bg-white/[0.05]"
          aria-label="Your account"
        >
          <span className="relative">
            <Avatar name={user.name} color={user.avatarColor} size={32} />
            {!user.hasPin && <span className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-bg bg-accent" />}
          </span>
          <span className="min-w-0">
            <span className="block truncate text-[14px] font-medium">{user.name}</span>
            <span className="block text-[12px] text-muted">{user.hasPin ? 'Account' : 'Add a PIN'}</span>
          </span>
        </button>
      )}
    </aside>
  );
}

function SideLink({ to, label, icon, active, tint = false }: { to: string; label: string; icon: React.ReactNode; active: boolean; tint?: boolean }) {
  return (
    <motion.li variants={listItem}>
      <NavLink
        to={to}
        className={`flex h-10 items-center gap-3 rounded-[10px] px-3 text-[14px] transition-colors duration-200 ${active ? 'bg-white/[0.06] text-text' : 'text-muted hover:bg-white/[0.04] hover:text-text'}`}
      >
        <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-[8px] ${tint ? 'bg-accent/25 text-accent' : 'bg-white/[0.06]'}`}>{icon}</span>
        <span className="truncate">{label}</span>
      </NavLink>
    </motion.li>
  );
}
