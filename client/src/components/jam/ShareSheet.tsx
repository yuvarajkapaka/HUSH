import { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { BottomSheet } from '../BottomSheet.tsx';
import { CheckIcon, ShareIcon } from '../icons.tsx';

export function ShareSheet({ code, open, onClose }: { code: string; open: boolean; onClose: () => void }) {
  const url = `${location.origin}/jam/${code}`;
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard blocked: the link is shown below anyway */
    }
  };

  return (
    <BottomSheet open={open} onClose={onClose} label="Invite friends">
      <div className="flex flex-col items-center px-6 pb-4 text-center">
        <h2 className="text-[20px] font-semibold">Invite friends</h2>
        <p className="mt-1 text-[14px] text-muted">Scan, or share the link. They'll hear exactly what you hear.</p>
        <div className="mt-5 rounded-[20px] bg-text p-4">
          <QRCodeSVG value={url} size={184} bgColor="#F2F2F5" fgColor="#0B0B0F" level="M" />
        </div>
        <div className="mt-4 font-display text-[28px] font-semibold tracking-[0.3em]">{code}</div>
        <div className="mt-1 max-w-full truncate text-[13px] text-muted">{url}</div>
        <div className="mt-5 flex w-full gap-3">
          <button type="button" onClick={copy} className="flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-card-hi text-[15px] font-medium">
            {copied ? <CheckIcon size={18} /> : null}
            {copied ? 'Copied' : 'Copy link'}
          </button>
          {'share' in navigator && (
            <button
              type="button"
              onClick={() => void navigator.share({ title: 'Join my Jam on Hush', url }).catch(() => {})}
              className="flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-text text-[15px] font-semibold text-bg"
            >
              <ShareIcon size={18} />
              Share
            </button>
          )}
        </div>
      </div>
    </BottomSheet>
  );
}
