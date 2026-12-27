import { useRef, useState } from 'react';
import { Download, FileSpreadsheet, RotateCcw, Trash2, Upload } from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { createEmptyState, createSampleState } from '../engine/taxConstants';
import type { AppState } from '../engine/types';
import { getTranslations } from '../i18n/translations';
import { downloadGrantsCsv, downloadJsonBackup } from '../storage/localStore';

interface BackupPageProps {
  state: AppState;
  onReplaceState: (next: AppState) => void;
  onRefreshFx?: () => void;
}

export function BackupPage({ state, onReplaceState, onRefreshFx }: BackupPageProps) {
  const t = getTranslations(state.language);
  const fileRef = useRef<HTMLInputElement>(null);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [showClearConfirm, setShowClearConfirm] = useState(false);

  const handleImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as AppState;
        if (!parsed || !Array.isArray(parsed.rsuGrants) || !Array.isArray(parsed.esppLots)) {
          throw new Error('Invalid schema');
        }
        onReplaceState({ ...parsed, version: 1 });
        setStatusMsg({ type: 'ok', text: t.backup.importSuccess });
      } catch {
        setStatusMsg({ type: 'err', text: t.backup.importError });
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleClear = () => {
    setShowClearConfirm(true);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">{t.backup.title}</h1>
        <p className="mt-1 text-sm text-slate-500">{t.backup.subtitle}</p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <p className="text-xs font-medium text-slate-500">{t.backup.rsuCount}</p>
          <p className="mt-2 text-2xl font-bold text-indigo-600 tabular-nums">
            {state.rsuGrants.length}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <p className="text-xs font-medium text-slate-500">{t.backup.esppCount}</p>
          <p className="mt-2 text-2xl font-bold text-teal-600 tabular-nums">
            {state.esppLots.length}
          </p>
        </div>
      </div>

      {statusMsg && (
        <div
          className={`rounded-xl px-4 py-3 text-sm font-medium ${
            statusMsg.type === 'ok'
              ? 'bg-emerald-50 text-emerald-800'
              : 'bg-red-50 text-red-800'
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <button
          onClick={() => downloadJsonBackup(state)}
          className="group flex items-start gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 text-start shadow-xs transition duration-150 hover:-translate-y-0.5 hover:border-indigo-400 hover:shadow-md dark:hover:border-indigo-400/70"
        >
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 transition group-hover:bg-indigo-600 group-hover:text-white dark:bg-indigo-500/20 dark:text-indigo-300 dark:group-hover:bg-indigo-500 dark:group-hover:text-white">
            <Download className="h-5 w-5" />
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-slate-900">{t.backup.exportJson}</span>
            <span className="mt-0.5 block text-xs leading-relaxed text-slate-500">
              {t.backup.exportJsonDesc}
            </span>
          </span>
        </button>

        <button
          onClick={() => fileRef.current?.click()}
          className="group flex items-start gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 text-start shadow-xs transition duration-150 hover:-translate-y-0.5 hover:border-emerald-300 hover:shadow-md dark:hover:border-emerald-400/60"
        >
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 transition group-hover:bg-emerald-600 group-hover:text-white dark:bg-emerald-500/20 dark:text-emerald-300 dark:group-hover:bg-emerald-500 dark:group-hover:text-white">
            <Upload className="h-5 w-5" />
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-slate-900">{t.backup.importJson}</span>
            <span className="mt-0.5 block text-xs leading-relaxed text-slate-500">
              {t.backup.importJsonDesc}
            </span>
          </span>
        </button>
        <input ref={fileRef} type="file" accept=".json,application/json" onChange={handleImport} className="hidden" />

        <button
          onClick={() => downloadGrantsCsv(state)}
          className="group flex items-start gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 text-start shadow-xs transition duration-150 hover:-translate-y-0.5 hover:border-teal-300 hover:shadow-md dark:hover:border-teal-400/60"
        >
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-600 transition group-hover:bg-teal-600 group-hover:text-white dark:bg-teal-500/20 dark:text-teal-300 dark:group-hover:bg-teal-500 dark:group-hover:text-white">
            <FileSpreadsheet className="h-5 w-5" />
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-slate-900">{t.backup.exportCsv}</span>
            <span className="mt-0.5 block text-xs leading-relaxed text-slate-500">
              {t.backup.exportCsvDesc}
            </span>
          </span>
        </button>

        <button
          onClick={() => {
            const sample = createSampleState();
            onReplaceState({
              ...sample,
              language: state.language,
              currency: state.currency,
              theme: state.theme ?? sample.theme,
              fx: state.fx,
              esppLots: sample.esppLots.map((lot) => ({
                ...lot,
                fxAtPurchase: state.fx.liveRate ?? lot.fxAtPurchase,
              })),
            });
            if (state.fx.liveRate === null) {
              onRefreshFx?.();
            }
          }}
          className="group flex items-start gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 text-start shadow-xs transition duration-150 hover:-translate-y-0.5 hover:border-amber-300 hover:shadow-md dark:hover:border-amber-400/60"
        >
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600 transition group-hover:bg-amber-500 group-hover:text-white dark:bg-amber-500/20 dark:text-amber-300 dark:group-hover:bg-amber-500 dark:group-hover:text-white">
            <RotateCcw className="h-5 w-5" />
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-slate-900">{t.backup.resetSample}</span>
            <span className="mt-0.5 block text-xs leading-relaxed text-slate-500">
              {t.backup.resetSampleDesc}
            </span>
          </span>
        </button>
      </div>

      <div className="flex flex-col gap-4 rounded-2xl border border-red-200/80 bg-white p-5 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-sm font-semibold text-red-700">
            {state.language === 'he' ? 'איפוס ומחיקת נתונים' : 'Reset & Delete Data'}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            {state.language === 'he'
              ? 'מוחק לצמיתות את כל מענקי ה-RSU, מנות ה-ESPP וההגדרות השמורות במכשיר זה.'
              : 'Permanently removes all saved RSU grants, ESPP lots, and settings from this device.'}
          </p>
        </div>
        <button
          onClick={handleClear}
          className="inline-flex shrink-0 items-center justify-center gap-2 self-start rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm font-semibold text-red-700 transition hover:bg-red-100 sm:self-auto"
        >
          <Trash2 className="h-4 w-4" />
          {t.backup.clearAll}
        </button>
      </div>

      <ConfirmDialog
        open={showClearConfirm}
        title={state.language === 'he' ? 'למחוק את כל הנתונים?' : 'Clear All Data?'}
        message={t.backup.confirmClear}
        confirmLabel={t.backup.clearAll}
        cancelLabel={t.rsu.cancel}
        onCancel={() => setShowClearConfirm(false)}
        onConfirm={() => {
          onReplaceState(createEmptyState());
          setShowClearConfirm(false);
        }}
      />
    </div>
  );
}
