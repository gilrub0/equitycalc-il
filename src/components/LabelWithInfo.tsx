import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Info, X } from 'lucide-react';

interface LabelWithInfoProps {
  label: string;
  tooltip: string;
}

export function LabelWithInfo({ label, tooltip }: LabelWithInfoProps) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
      <span>{label}</span>
      <span className="group relative inline-flex items-center">
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setOpen((prev) => !prev);
          }}
          aria-label={label}
          aria-expanded={open}
          className="inline-flex cursor-pointer items-center justify-center rounded-full p-0.5 text-slate-400 transition hover:text-emerald-600 focus:text-emerald-600 focus:outline-none dark:hover:text-emerald-400 dark:focus:text-emerald-400"
        >
          <Info className="h-3.5 w-3.5" />
        </button>

        {/* Desktop hover tooltip */}
        <span className="pointer-events-none invisible absolute bottom-full start-1/2 z-50 mb-1.5 hidden w-56 -translate-x-1/2 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] font-normal leading-snug text-slate-100 opacity-0 shadow-lg transition group-hover:visible group-hover:opacity-100 sm:block rtl:translate-x-1/2">
          {tooltip}
        </span>
      </span>

      {/* Click / tap modal (never clipped on mobile or inside form modals) */}
      {open &&
        createPortal(
          <div
            className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
            role="dialog"
            aria-modal="true"
            aria-label={label}
            onClick={(e) => {
              e.stopPropagation();
              setOpen(false);
            }}
          >
            <div
              className="mx-auto w-full max-w-[min(100%,20rem)] rounded-md border border-slate-200 bg-white p-4 text-start shadow-xl dark:border-slate-700 dark:bg-[#0e141b]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2 dark:border-slate-700/80">
                <div className="flex items-center gap-2">
                  <Info className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {label}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close"
                  className="shrink-0 rounded-md p-0.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="mt-2.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {tooltip}
              </p>
            </div>
          </div>,
          document.body
        )}
    </span>
  );
}
