import { useState } from 'react';
import { ChevronDown, ChevronUp, RefreshCw, RotateCcw } from 'lucide-react';
import { DEFAULT_TAX_CONFIG_2026 } from '../engine/taxConstants';
import { getAnnualBaseIncomeILS } from '../engine/taxEngine';
import type { AppState, FxState, SalaryProfile, TaxConfig } from '../engine/types';
import { getTranslations } from '../i18n/translations';
import { formatILS } from '../utils/format';

interface SettingsPageProps {
  state: AppState;
  activeFxRate: number;
  onUpdateSalary: (salary: SalaryProfile) => void;
  onUpdateFx: (fx: Partial<FxState>) => void;
  onRefreshFx: () => void;
  onUpdateTaxConfig: (cfg: TaxConfig) => void;
}

const MONTHS_EN = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const MONTHS_HE = [
  'ינואר',
  'פברואר',
  'מרץ',
  'אפריל',
  'מאי',
  'יוני',
  'יולי',
  'אוגוסט',
  'ספטמבר',
  'אוקטובר',
  'נובמבר',
  'דצמבר',
];

export function SettingsPage({
  state,
  activeFxRate,
  onUpdateSalary,
  onUpdateFx,
  onRefreshFx,
  onUpdateTaxConfig,
}: SettingsPageProps) {
  const t = getTranslations(state.language);
  const isHe = state.language === 'he';
  const [showAdvanced, setShowAdvanced] = useState(false);

  const hasRaise =
    typeof state.salary.raiseEffectiveMonth === 'number' &&
    state.salary.raiseEffectiveMonth >= 1 &&
    state.salary.raiseEffectiveMonth <= 12;

  const annualBaseILS = getAnnualBaseIncomeILS(state.salary);
  const monthNames = isHe ? MONTHS_HE : MONTHS_EN;

  const toggleRaise = (enabled: boolean) => {
    if (enabled) {
      onUpdateSalary({
        ...state.salary,
        raiseEffectiveMonth: state.salary.raiseEffectiveMonth ?? 7,
        raiseNewMonthlyGrossILS:
          state.salary.raiseNewMonthlyGrossILS && state.salary.raiseNewMonthlyGrossILS > 0
            ? state.salary.raiseNewMonthlyGrossILS
            : state.salary.monthlyGrossSalaryILS,
      });
    } else {
      onUpdateSalary({
        ...state.salary,
        raiseEffectiveMonth: undefined,
        raiseNewMonthlyGrossILS: undefined,
      });
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">{t.settings.title}</h1>
        <p className="mt-1 text-sm text-slate-500">{t.settings.subtitle}</p>
      </div>

      {/* Salary Profile */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900">{t.settings.salarySection}</h2>
          <div className="rounded-xl bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700">
            {isHe ? 'הכנסה שנתית ברוטו משוערת:' : 'Est. Annual Gross:'}{' '}
            <span className="tabular-nums font-bold">{formatILS(annualBaseILS)}</span>
          </div>
        </div>

        {(() => {
          const currentMonth = new Date().getMonth() + 1;
          const raiseMonth = Math.max(2, Math.min(12, state.salary.raiseEffectiveMonth ?? 7));
          const rangeEndMonth = raiseMonth <= currentMonth ? currentMonth : 12;

          return (
            <>
              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                {!hasRaise ? (
                  <label className="block text-sm">
                    <span className="font-medium text-slate-700">{t.settings.monthlyGross}</span>
                    <input
                      type="number"
                      min={0}
                      step={500}
                      value={state.salary.monthlyGrossSalaryILS}
                      onChange={(e) =>
                        onUpdateSalary({
                          ...state.salary,
                          monthlyGrossSalaryILS: Math.max(0, Number(e.target.value)),
                        })
                      }
                      className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold tabular-nums focus:border-indigo-500 focus:outline-none"
                    />
                  </label>
                ) : (
                  <div className="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50/40 p-3.5 sm:col-span-2">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <label className="block text-sm">
                        <span className="font-medium text-slate-700">
                          {isHe
                            ? `חודשים 1–${raiseMonth - 1} (${monthNames[0]}–${monthNames[raiseMonth - 2]})`
                            : `Months 1–${raiseMonth - 1} (${monthNames[0]}–${monthNames[raiseMonth - 2]})`}
                        </span>
                        <input
                          type="number"
                          min={0}
                          step={500}
                          value={state.salary.monthlyGrossSalaryILS}
                          onChange={(e) =>
                            onUpdateSalary({
                              ...state.salary,
                              monthlyGrossSalaryILS: Math.max(0, Number(e.target.value)),
                            })
                          }
                          className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold tabular-nums focus:border-indigo-500 focus:outline-none"
                        />
                      </label>

                      <label className="block text-sm">
                        <span className="font-medium text-slate-700">
                          {isHe ? 'חודש שינוי (x)' : 'Raise Month (x)'}
                        </span>
                        <select
                          value={raiseMonth}
                          onChange={(e) =>
                            onUpdateSalary({
                              ...state.salary,
                              raiseEffectiveMonth: Number(e.target.value),
                            })
                          }
                          className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                        >
                          {monthNames.slice(1).map((name, idx) => (
                            <option key={name} value={idx + 2}>
                              {idx + 2} · {name}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="block text-sm">
                        <span className="font-medium text-slate-700">
                          {isHe
                            ? `חודשים ${raiseMonth}–${rangeEndMonth} (${monthNames[raiseMonth - 1]}–${monthNames[rangeEndMonth - 1]})`
                            : `Months ${raiseMonth}–${rangeEndMonth} (${monthNames[raiseMonth - 1]}–${monthNames[rangeEndMonth - 1]})`}
                        </span>
                        <input
                          type="number"
                          min={0}
                          step={500}
                          value={
                            state.salary.raiseNewMonthlyGrossILS ??
                            state.salary.monthlyGrossSalaryILS
                          }
                          onChange={(e) =>
                            onUpdateSalary({
                              ...state.salary,
                              raiseNewMonthlyGrossILS: Math.max(0, Number(e.target.value)),
                            })
                          }
                          className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold tabular-nums focus:border-indigo-500 focus:outline-none"
                        />
                      </label>
                    </div>
                  </div>
                )}

                <label className="block text-sm">
                  <span className="font-medium text-slate-700">{t.settings.creditPoints}</span>
                  <input
                    type="number"
                    min={0}
                    step={0.25}
                    value={state.salary.creditPoints}
                    onChange={(e) =>
                      onUpdateSalary({
                        ...state.salary,
                        creditPoints: Math.max(0, Number(e.target.value)),
                      })
                    }
                    className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-indigo-500 focus:outline-none"
                  />
                  <span className="mt-1 block text-xs text-slate-500">{t.settings.creditHint}</span>
                </label>

                {/* Optional Annual Bonus directly in Salary Profile */}
                <label className={`block text-sm ${hasRaise ? '' : 'sm:col-span-2'}`}>
                  <span className="font-medium text-slate-700">
                    {isHe ? 'בונוסים שנתיים (₪ — אופציונלי)' : 'Annual Bonuses (₪ — optional)'}
                  </span>
                  <input
                    type="number"
                    min={0}
                    step={1000}
                    value={state.salary.annualBonusILS}
                    onChange={(e) =>
                      onUpdateSalary({
                        ...state.salary,
                        annualBonusILS: Math.max(0, Number(e.target.value)),
                      })
                    }
                    placeholder="0"
                    className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-indigo-500 focus:outline-none"
                  />
                  <span className="mt-1 block text-xs text-slate-500">
                    {isHe
                      ? 'נוסף להכנסה השנתית מעבר לשכר החודשי × 12 לצורך חישוב מדויק של מדרגת המס ומס היסף.'
                      : 'Added on top of monthly salary × 12 for more accurate marginal tax bracket and Mas Yesef estimates.'}
                  </span>
                </label>
              </div>

              {/* Mid-Year Salary Raise Toggle */}
              <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <label className="flex cursor-pointer items-center justify-between gap-3">
                  <div>
                    <span className="block text-sm font-medium text-slate-800">
                      {isHe
                        ? 'העלאת שכר במהלך השנה (אופציונלי)'
                        : 'Salary Raise During the Year (optional)'}
                    </span>
                    <span className="block text-xs text-slate-500">
                      {isHe
                        ? 'החלף את השכר החודשי בשני טווחי חודשים (לפני השינוי ואחריו).'
                        : 'Replaces the single monthly salary with two month ranges (before and from the raise month).'}
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={hasRaise}
                    onChange={(e) => toggleRaise(e.target.checked)}
                    className="h-4 w-4 shrink-0 rounded accent-indigo-600"
                  />
                </label>
              </div>
            </>
          );
        })()}

        {/* Expandable Advanced income */}
        <button
          type="button"
          onClick={() => setShowAdvanced(!showAdvanced)}
          className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-indigo-600 hover:text-indigo-700"
        >
          {showAdvanced ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          {t.settings.advancedToggle}
        </button>

        {showAdvanced && (
          <div className="mt-4 grid grid-cols-1 gap-4 rounded-xl bg-slate-50 p-4 sm:grid-cols-2">
            <label className="block text-sm sm:col-span-2">
              <span className="font-medium text-slate-700">{t.settings.otherCapitalGains}</span>
              <input
                type="number"
                min={0}
                step={1000}
                value={state.salary.otherAnnualCapitalGainsILS}
                onChange={(e) =>
                  onUpdateSalary({
                    ...state.salary,
                    otherAnnualCapitalGainsILS: Math.max(0, Number(e.target.value)),
                  })
                }
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm tabular-nums focus:border-indigo-500 focus:outline-none"
              />
            </label>
          </div>
        )}
      </div>

      {/* USD / ILS FX Rate */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">{t.settings.fxSection}</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {t.settings.liveFetched}:{' '}
              <strong className="tabular-nums text-slate-800">
                {state.fx.liveRate ? `₪${state.fx.liveRate.toFixed(4)}` : '—'}
              </strong>
              {state.fx.lastFetchedISO && (
                <>
                  {' '}
                  · {t.settings.lastUpdated}:{' '}
                  {new Date(state.fx.lastFetchedISO).toLocaleTimeString()}
                </>
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onRefreshFx}
            disabled={state.fx.fetchStatus === 'loading'}
            className="inline-flex items-center gap-1.5 self-start rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${state.fx.fetchStatus === 'loading' ? 'animate-spin' : ''}`}
            />
            {t.settings.fetchNow}
          </button>
        </div>

        {state.fx.fetchStatus === 'error' && (
          <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
            {t.settings.unavailable}
          </p>
        )}

        <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <label className="flex cursor-pointer items-center gap-3">
            <input
              type="checkbox"
              checked={state.fx.overrideEnabled}
              onChange={(e) => onUpdateFx({ overrideEnabled: e.target.checked })}
              className="h-4 w-4 rounded accent-indigo-600"
            />
            <span className="text-sm font-medium text-slate-700">{t.settings.overrideToggle}</span>
          </label>

          <div className="flex items-center gap-3">
            <label className="flex items-center gap-2 text-sm">
              <span className="text-slate-600">{t.settings.overrideRate}</span>
              <input
                type="number"
                min={1}
                max={10}
                step={0.01}
                disabled={!state.fx.overrideEnabled}
                value={state.fx.overrideRate}
                onChange={(e) =>
                  onUpdateFx({ overrideRate: Math.max(0.1, Number(e.target.value)) })
                }
                className="w-28 rounded-xl border border-slate-300 px-3 py-1.5 text-sm font-semibold tabular-nums disabled:bg-slate-100 disabled:text-slate-400 focus:border-indigo-500 focus:outline-none"
              />
            </label>
            <span className="rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-bold text-indigo-700 tabular-nums">
              1$ = ₪{activeFxRate.toFixed(3)}
            </span>
          </div>
        </div>
      </div>

      {/* 2026 Israeli Tax Brackets */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-900">{t.settings.bracketsSection}</h2>
          <button
            type="button"
            onClick={() => onUpdateTaxConfig(structuredClone(DEFAULT_TAX_CONFIG_2026))}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {t.settings.resetDefaults}
          </button>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[400px] text-start text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-xs text-slate-500">
                <th className="py-2 text-start">Bracket #</th>
                <th className="py-2 text-start">Annual Limit (ILS)</th>
                <th className="py-2 text-end">Rate (%)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {state.taxConfig.bracketsAnnual.map((b, idx) => (
                <tr key={idx}>
                  <td className="py-2.5 font-medium text-slate-700">#{idx + 1}</td>
                  <td className="py-2.5 tabular-nums text-slate-800">
                    {b.upTo === null ? '∞' : formatILS(b.upTo)}
                  </td>
                  <td className="py-2.5 text-end font-semibold tabular-nums text-indigo-700">
                    {(b.rate * 100).toFixed(0)}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <p className="mt-3 text-xs text-slate-500">{t.settings.blCeilingNote}</p>
        <p className="mt-2 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600">
          {t.settings.disclaimer}
        </p>
      </div>
    </div>
  );
}
