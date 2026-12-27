import { Info } from 'lucide-react';

interface LabelWithInfoProps {
  label: string;
  tooltip: string;
}

export function LabelWithInfo({ label, tooltip }: LabelWithInfoProps) {
  return (
    <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
      <span>{label}</span>
      <span className="group relative inline-flex cursor-help items-center">
        <Info className="h-3.5 w-3.5 text-slate-400 transition group-hover:text-emerald-600 dark:group-hover:text-emerald-400" />
        <span className="pointer-events-none invisible absolute bottom-full start-1/2 z-50 mb-1.5 w-56 -translate-x-1/2 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] font-normal leading-snug text-slate-100 opacity-0 shadow-lg transition group-hover:visible group-hover:opacity-100 rtl:translate-x-1/2">
          {tooltip}
        </span>
      </span>
    </span>
  );
}
