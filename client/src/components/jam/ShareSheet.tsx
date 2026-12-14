import { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { BottomSheet } from '../BottomSheet.tsx';
import { AnimatePresence, motion } from 'motion/react';
import { EASE_IN, EASE_OUT } from '../../lib/motion.ts';
import { CheckIcon, ShareIcon } from '../icons.tsx';
import { JamCode } from './JamCode.tsx';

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
        <div className="mt-5">
          <JamCode code={code} size="md" />
        </div>
        <div className="mt-2 max-w-full truncate text-[13px] text-faint">{url}</div>
        <div className="mt-5 flex w-full gap-3">
          <button type="button" onClick={copy} className="press flex h-12 flex-1 items-center justify-center rounded-full bg-card-hi text-[15px] font-medium">
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.span
                key={copied ? 'done' : 'copy'}
                className="flex items-center gap-2"
                initial={{ opacity: 0, scale: 0.85, filter: 'blur(4px)' }}
                animate={{ opacity: 1, scale: 1, filter: 'blur(0px)', transition: { duration: 0.2, ease: EASE_OUT } }}
                exit={{ opacity: 0, scale: 0.85, filter: 'blur(4px)', transition: { duration: 0.12, ease: EASE_IN } }}
              >
                {copied && <CheckIcon size={18} />}
                {copied ? 'Copied' : 'Copy link'}
              </motion.span>
            </AnimatePresence>
          </button>
          {'share' in navigator && (
            <button
              type="button"
              onClick={() => void navigator.share({ title: 'Join my Jam on Hush', url }).catch(() => {})}
              className="press flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-text text-[15px] font-semibold text-bg"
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
