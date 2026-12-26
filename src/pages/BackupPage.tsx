import { useRef, useState } from 'react';
import { Database, Download, FileSpreadsheet, RotateCcw, Trash2, Upload } from 'lucide-react';
import { createEmptyState, createSampleState } from '../engine/taxConstants';
import type { AppState } from '../engine/types';
import { getTranslations } from '../i18n/translations';
import {
  downloadGrantsCsv,
  downloadJsonBackup,
  getStorageSizeBytes,
} from '../storage/localStore';

interface BackupPageProps {
  state: AppState;
  onReplaceState: (next: AppState) => void;
}

export function BackupPage({ state, onReplaceState }: BackupPageProps) {
  const t = getTranslations(state.language);
  const fileRef = useRef<HTMLInputElement>(null);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const bytes = getStorageSizeBytes();
  const kb = (bytes / 1024).toFixed(1);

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
    if (!window.confirm(t.backup.confirmClear)) return;
    onReplaceState(createEmptyState());
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">{t.backup.title}</h1>
        <p className="mt-1 text-sm text-slate-500">{t.backup.subtitle}</p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <Database className="h-4 w-4 text-emerald-600" />
            {t.backup.storageUsed}
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">{kb} KB</p>
        </div>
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
          className="flex items-center justify-center gap-2 rounded-2xl border border-indigo-200 bg-indigo-600 px-5 py-4 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700"
        >
          <Download className="h-4 w-4" />
          {t.backup.exportJson}
        </button>

        <button
          onClick={() => fileRef.current?.click()}
          className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-5 py-4 text-sm font-semibold text-slate-800 shadow-xs transition hover:bg-slate-50"
        >
          <Upload className="h-4 w-4 text-indigo-600" />
          {t.backup.importJson}
        </button>
        <input ref={fileRef} type="file" accept=".json,application/json" onChange={handleImport} className="hidden" />

        <button
          onClick={() => downloadGrantsCsv(state)}
          className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-5 py-4 text-sm font-semibold text-slate-800 shadow-xs transition hover:bg-slate-50"
        >
          <FileSpreadsheet className="h-4 w-4 text-teal-600" />
          {t.backup.exportCsv}
        </button>

        <button
          onClick={() => onReplaceState(createSampleState())}
          className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-5 py-4 text-sm font-semibold text-slate-800 shadow-xs transition hover:bg-slate-50"
        >
          <RotateCcw className="h-4 w-4 text-slate-600" />
          {t.backup.resetSample}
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
    </div>
  );
}
