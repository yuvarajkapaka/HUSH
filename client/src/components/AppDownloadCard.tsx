import { ChevronRightIcon, DownloadIcon } from './icons.tsx';

/** "Get the Android app" card linking to the APK. Hidden when the page is already running inside the Android app (see main.tsx). */
export function AppDownloadCard({ className = '' }: { className?: string }) {
  if (sessionStorage.getItem('hush-in-app') === '1') return null;
  return (
    <div className={className}>
      <a
        href="/hush.apk"
        download="Hush.apk"
        className="press flex items-center gap-3.5 rounded-[18px] border border-white/[0.05] bg-white/[0.04] px-4 py-3.5 transition-colors hover:bg-white/[0.07]"
      >
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-accent/15 text-accent">
          <DownloadIcon size={20} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-medium">Get the Android app</span>
          <span className="block text-[13px] text-muted">Full screen, plays in the background · APK, 0.5 MB</span>
        </span>
        <ChevronRightIcon size={20} className="text-muted" />
      </a>
    </div>
  );
}
