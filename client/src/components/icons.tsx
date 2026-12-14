import type { SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function make(paths: React.ReactNode, filled = false) {
  return function Icon({ size = 24, ...rest }: IconProps) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill={filled ? 'currentColor' : 'none'}
        stroke={filled ? 'none' : 'currentColor'}
        strokeWidth={1.9}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        {...rest}
      >
        {paths}
      </svg>
    );
  };
}

export const HomeIcon = make(<path d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z" />);
export const SearchIcon = make(
  <>
    <circle cx="11" cy="11" r="6.5" />
    <path d="m20 20-4.2-4.2" />
  </>,
);
export const LibraryIcon = make(
  <>
    <path d="M5 4v16M9.5 4v16" />
    <path d="m14 4.5 4.5 15" />
  </>,
);
export const JamIcon = make(
  <>
    <circle cx="9" cy="8.5" r="3" />
    <path d="M3.5 19a5.5 5.5 0 0 1 11 0" />
    <circle cx="17" cy="9.5" r="2.4" />
    <path d="M16 14.2a4.6 4.6 0 0 1 5 4.8" />
  </>,
);
export const NextIcon = make(<path d="M6 5.5v13l9.5-6.5zM18 5v14" />, false);
export const PrevIcon = make(<path d="M18 5.5v13L8.5 12zM6 5v14" />, false);
export const ShuffleIcon = make(
  <>
    <path d="M16 4h4v4M20 4l-6.5 6.5M4 20l6-6M16 20h4v-4M20 20 4 4" />
  </>,
);
export const RepeatIcon = make(
  <>
    <path d="M17 2.5 20 5.5l-3 3" />
    <path d="M4 11.5v-1a5 5 0 0 1 5-5h11" />
    <path d="M7 21.5 4 18.5l3-3" />
    <path d="M20 12.5v1a5 5 0 0 1-5 5H4" />
  </>,
);
export const RepeatOneIcon = make(
  <>
    <path d="M17 2.5 20 5.5l-3 3" />
    <path d="M4 11.5v-1a5 5 0 0 1 5-5h11" />
    <path d="M7 21.5 4 18.5l3-3" />
    <path d="M20 12.5v1a5 5 0 0 1-5 5H4" />
    <path d="M11 10.5h1.5v4.5" />
  </>,
);
export const HeartIcon = make(
  <path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z" />,
);
export const HeartFilledIcon = make(
  <path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z" />,
  true,
);
export const ChevronDownIcon = make(<path d="m6 9.5 6 6 6-6" />);
export const ChevronLeftIcon = make(<path d="m14.5 6-6 6 6 6" />);
export const QueueIcon = make(
  <>
    <path d="M4 6h12M4 11h12M4 16h7" />
    <path d="M18 13v7M15.5 17.5 18 20l2.5-2.5" />
  </>,
);
export const MoreIcon = make(
  <>
    <circle cx="5.5" cy="12" r="1.3" fill="currentColor" />
    <circle cx="12" cy="12" r="1.3" fill="currentColor" />
    <circle cx="18.5" cy="12" r="1.3" fill="currentColor" />
  </>,
);
export const PlusIcon = make(<path d="M12 5v14M5 12h14" />);
export const HistoryIcon = make(
  <>
    <path d="M3.5 12a8.5 8.5 0 1 0 2.5-6" />
    <path d="M3.5 4.5V8H7" />
    <path d="M12 8v4.2l2.8 1.8" />
  </>,
);
export const ChevronRightIcon = make(<path d="m9.5 6 6 6-6 6" />);
export const CloseIcon = make(<path d="M6 6l12 12M18 6 6 18" />);
export const ShareIcon = make(
  <>
    <path d="M12 15V4M8 7.5 12 3.5l4 4" />
    <path d="M5 12.5V19a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-6.5" />
  </>,
);
export const SendIcon = make(<path d="M5 12h13M12.5 5.5 19 12l-6.5 6.5" />);
export const CheckIcon = make(<path d="m5 12.5 4.5 4.5L19 7.5" />);
export const GripIcon = make(<path d="M8 9h8M8 15h8" />);
export const SkipVoteIcon = make(
  <>
    <path d="M5 6v12l8-6zM13 6v12l6-6" />
  </>,
);
export const MusicIcon = make(
  <>
    <path d="M9 18V6l10-2v12" />
    <circle cx="6.5" cy="18" r="2.5" />
    <circle cx="16.5" cy="16" r="2.5" />
  </>,
);
export const TrashIcon = make(<path d="M5 7h14M10 11v6M14 11v6M6.5 7l.8 12a1 1 0 0 0 1 1h7.4a1 1 0 0 0 1-1l.8-12M9.5 7V4.5h5V7" />);
export const CloudOffIcon = make(
  <>
    <path d="M3 3l18 18" />
    <path d="M8.5 7.6A5 5 0 0 1 17 10a4 4 0 0 1 3.1 6.5M15.5 18H7a4 4 0 0 1-1.2-7.8" />
  </>,
);
export const LyricsIcon = make(
  <>
    <path d="M4 6h11M4 10h11M4 14h7" />
    <path d="M18 19.5a2 2 0 1 1-2-2h2V9l3-1" />
  </>,
);
export const SlidersIcon = make(
  <>
    <path d="M6 4v6M6 14v6M12 4v2M12 10v10M18 4v10M18 18v2" />
    <path d="M4 12h4M10 8h4M16 16h4" />
  </>,
);
export const DownloadIcon = make(
  <>
    <path d="M12 4v11" />
    <path d="m7 10.5 5 5 5-5" />
    <path d="M5 19.5h14" />
  </>,
);
export const DownloadedIcon = make(
  <>
    <circle cx="12" cy="12" r="9" fill="currentColor" stroke="none" />
    <path d="M12 7.5v7m-3-3 3 3 3-3" stroke="#0B0B0F" />
  </>,
);
export const CopyIcon = make(
  <>
    <rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2.5" />
    <path d="M15.5 8.5V6.5A2.5 2.5 0 0 0 13 4H6.5A2.5 2.5 0 0 0 4 6.5V13a2.5 2.5 0 0 0 2.5 2.5h2" />
  </>,
);
export const HeadphonesIcon = make(
  <>
    <path d="M4 15v-3a8 8 0 0 1 16 0v3" />
    <rect x="3.5" y="14" width="4.5" height="6.5" rx="1.6" />
    <rect x="16" y="14" width="4.5" height="6.5" rx="1.6" />
  </>,
);
export const VolumeIcon = make(
  <>
    <path d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z" />
    <path d="M15.5 9a4 4 0 0 1 0 6" />
    <path d="M18.2 6.5a7.5 7.5 0 0 1 0 11" />
  </>,
);
export const MuteIcon = make(
  <>
    <path d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z" />
    <path d="m16 9.5 5 5M21 9.5l-5 5" />
  </>,
);
export const MoonIcon = make(<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />);
