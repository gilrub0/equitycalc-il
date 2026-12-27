import { useState } from 'react';
import { CheckCircle2, Clock, Loader2, Pencil, Plus, RefreshCw, Trash2, X } from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { LabelWithInfo } from '../components/LabelWithInfo';
import { calculateRsuSaleTax, getUnlockDateISO } from '../engine/taxEngine';
import type {
  AppState,
  CompanyType,
  RsuGrant,
  RsuTrack,
  VestingScheduleId,
} from '../engine/types';
import {
  calculateVesting,
  DEFAULT_VESTING_SCHEDULE,
  VESTING_PROFILES,
} from '../engine/vesting';
import { getTranslations } from '../i18n/translations';
import { fetch30DayAvgBeforeGrant, lookupTickerQuote } from '../services/stockService';
import { formatDate, formatMoney, formatPct, formatUSD } from '../utils/format';

interface RsuPageProps {
  state: AppState;
  fxRate: number;
  onAddGrant: (grant: RsuGrant) => void;
  onUpdateGrant: (grant: RsuGrant) => void;
  onDeleteGrant: (id: string) => void;
}

const emptyGrantForm = (preset?: Partial<RsuGrant>): Omit<RsuGrant, 'id'> => {
  const today = new Date().toISOString().slice(0, 10);
  return {
    ticker: preset?.ticker ?? '',
    companyName: preset?.companyName ?? '',
    grantDate: today,
    vestingStartDate: '',
    trusteeDepositDate: today,
    companyType: preset?.companyType ?? 'public', // default: public
    track: preset?.track ?? '102_capital_gains',
    vestingSchedule: preset?.vestingSchedule ?? DEFAULT_VESTING_SCHEDULE,
    totalShares: 100,
    vestedShares: 0,
    soldShares: 0,
    grant30DayAvgUSD: 0,
    currentPriceUSD: preset?.currentPriceUSD ?? 0,
    notes: '',
  };
};

export function RsuPage({ state, fxRate, onAddGrant, onUpdateGrant, onDeleteGrant }: RsuPageProps) {
  const t = getTranslations(state.language);
  const todayISO = new Date().toISOString().slice(0, 10);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [pendingDeleteGrant, setPendingDeleteGrant] = useState<RsuGrant | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState<Omit<RsuGrant, 'id'>>(emptyGrantForm());
  const [fetchStatus, setFetchStatus] = useState<'idle' | 'loading' | 'ok' | 'partial' | 'error'>(
    'idle'
  );

  const openNew = (preset?: Partial<RsuGrant>) => {
    setEditingId(null);
    setFetchStatus('idle');
    setForm(emptyGrantForm(preset));
    setShowModal(true);
  };

  const openEdit = (g: RsuGrant) => {
    setEditingId(g.id);
    setFetchStatus('idle');
    const { id: _id, ...rest } = g;
    setForm({
      ...rest,
      vestingStartDate: rest.vestingStartDate ?? '',
      soldShares: rest.soldShares ?? 0,
      vestingSchedule: rest.vestingSchedule ?? DEFAULT_VESTING_SCHEDULE,
    });
    setShowModal(true);
  };

  const vestingPreview = calculateVesting(
    form.vestingStartDate || form.grantDate,
    form.totalShares,
    form.vestingSchedule ?? DEFAULT_VESTING_SCHEDULE,
    todayISO
  );
  const previewSellable = Math.max(0, vestingPreview.vestedShares - (Number(form.soldShares) || 0));

  const handleAutoFetch = async (tickerOverride?: string, grantDateOverride?: string) => {
    const sym = (tickerOverride ?? form.ticker).trim().toUpperCase();
    const gDate = grantDateOverride ?? form.grantDate;
    if (!sym) return;

    setFetchStatus('loading');
    const [quote, avg30] = await Promise.all([
      lookupTickerQuote(sym, state.stockProxyUrl),
      form.companyType === 'public' && gDate
        ? fetch30DayAvgBeforeGrant(sym, gDate, state.stockProxyUrl)
        : Promise.resolve({ avgPriceUSD: null, tradingDaysUsed: 0 }),
    ]);

    setForm((prev) => ({
      ...prev,
      ticker: sym,
      companyName: quote.companyName ?? prev.companyName,
      currentPriceUSD: quote.currentPriceUSD ?? prev.currentPriceUSD,
      grant30DayAvgUSD: avg30.avgPriceUSD ?? prev.grant30DayAvgUSD,
    }));

    if (quote.currentPriceUSD !== null || avg30.avgPriceUSD !== null) {
      setFetchStatus('ok');
    } else if (quote.companyName) {
      setFetchStatus('partial');
    } else {
      setFetchStatus('error');
    }
  };

  const buildCleanedGrant = (): RsuGrant => {
    const schedule = form.vestingSchedule ?? DEFAULT_VESTING_SCHEDULE;
    const total = Math.max(0, Number(form.totalShares) || 0);
    const sold = Math.max(0, Number(form.soldShares) || 0);
    const cleanVestStart = form.vestingStartDate?.trim() || undefined;
    const v = calculateVesting(cleanVestStart || form.grantDate, total, schedule, todayISO);
    return {
      ...form,
      id: editingId ?? `rsu-${Date.now()}`,
      ticker: form.ticker.trim().toUpperCase() || 'RSU',
      companyName: form.companyName.trim() || form.ticker.trim().toUpperCase(),
      vestingStartDate: cleanVestStart,
      trusteeDepositDate: form.grantDate, // Section 102 clock always uses grantDate
      vestingSchedule: schedule,
      totalShares: total,
      vestedShares: v.vestedShares,
      soldShares: sold,
      nextVestDate: v.nextVestDateISO ?? undefined,
      grant30DayAvgUSD: Math.max(0, Number(form.grant30DayAvgUSD) || 0),
      currentPriceUSD: Math.max(0, Number(form.currentPriceUSD) || 0),
    };
  };

  const handleSave = (e: React.FormEvent, addAnother = false) => {
    e.preventDefault();
    const cleaned = buildCleanedGrant();
    if (editingId) onUpdateGrant(cleaned);
    else onAddGrant(cleaned);

    if (addAnother) {
      setEditingId(null);
      setFetchStatus('idle');
      setForm(
        emptyGrantForm({
          ticker: cleaned.ticker,
          companyName: cleaned.companyName,
          companyType: cleaned.companyType,
          track: cleaned.track,
          vestingSchedule: cleaned.vestingSchedule,
          currentPriceUSD: cleaned.currentPriceUSD,
        })
      );
    } else {
      setShowModal(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">{t.rsu.title}</h1>
          <p className="mt-1 text-sm text-slate-500">{t.rsu.subtitle}</p>
        </div>
        <button
          onClick={() => openNew()}
          className="inline-flex items-center justify-center gap-2 self-start rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700"
        >
          <Plus className="h-4 w-4" />
          {t.rsu.addGrant.replace('+ ', '')}
        </button>
      </div>

      {state.rsuGrants.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          {t.rsu.empty}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
          {state.rsuGrants.map((grant) => {
            const schedule = grant.vestingSchedule ?? DEFAULT_VESTING_SCHEDULE;
            const v = calculateVesting(
              grant.vestingStartDate || grant.grantDate,
              grant.totalShares,
              schedule,
              todayISO
            );
            const sold = grant.soldShares ?? 0;
            const sellableShares = Math.max(0, v.vestedShares - sold);
            const effectiveGrant: RsuGrant = { ...grant, vestedShares: sellableShares };

            const nowTax = calculateRsuSaleTax({
              grant: effectiveGrant,
              sharesToSell: sellableShares,
              salePriceUSD: grant.currentPriceUSD,
              fxRate,
              saleDateISO: todayISO,
              salary: state.salary,
              config: state.taxConfig,
            });
            const waitTax = calculateRsuSaleTax({
              grant: effectiveGrant,
              sharesToSell: sellableShares,
              salePriceUSD: grant.currentPriceUSD,
              fxRate,
              saleDateISO: todayISO,
              salary: state.salary,
              config: state.taxConfig,
              force102Qualified: true,
            });
            const progressPct = Math.min(
              100,
              (nowTax.monthsHeld / state.taxConfig.section102HoldingMonths) * 100
            );
            const unlockISO = getUnlockDateISO(
              grant.grantDate,
              state.taxConfig.section102HoldingMonths
            );
            const savingsILS = Math.max(0, waitTax.netTakeHomeILS - nowTax.netTakeHomeILS);

            return (
              <div
                key={grant.id}
                className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs transition hover:border-indigo-200"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-bold text-slate-900">{grant.ticker}</h2>
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                        {grant.companyType === 'public' ? t.rsu.public : t.rsu.private}
                      </span>
                      {grant.track === '102_capital_gains' ? (
                        nowTax.is102Qualified ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            {t.rsu.eligible}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-700">
                            <Clock className="h-3.5 w-3.5" />
                            {t.rsu.locked} · {nowTax.monthsRemainingTo102} {t.rsu.moLeft}
                          </span>
                        )
                      ) : (
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                          {grant.track === '102_ordinary' ? t.rsu.track102Ord : t.rsu.trackNon102}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      <bdi>{grant.companyName || grant.ticker}</bdi> · {t.rsu.grantDate}:{' '}
                      {formatDate(grant.grantDate, state.language)}
                      {v.nextVestDateISO && (
                        <>
                          {' '}
                          · {t.rsu.nextVest}: {formatDate(v.nextVestDateISO, state.language)}
                        </>
                      )}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => openEdit(grant)}
                      className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-indigo-600"
                      aria-label={t.rsu.editGrant}
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => setPendingDeleteGrant(grant)}
                      className="rounded-lg p-1.5 text-slate-400 transition hover:bg-red-50 hover:text-red-600"
                      aria-label={t.rsu.delete}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* 24-month progress bar */}
                {grant.track === '102_capital_gains' && (
                  <div className="mt-4">
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span>
                        {t.rsu.held}:{' '}
                        <span className="tabular-nums">
                          {nowTax.monthsHeld}/{state.taxConfig.section102HoldingMonths}
                        </span>{' '}
                        {state.language === 'he' ? 'חודשים' : 'mo'}
                      </span>
                      <span>
                        {t.rsu.unlockDate}: {formatDate(unlockISO, state.language)}
                      </span>
                    </div>
                    <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full rounded-full transition-all ${
                          nowTax.is102Qualified ? 'bg-emerald-500' : 'bg-amber-400'
                        }`}
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                  </div>
                )}

                {/* Key metrics */}
                <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3.5 text-sm sm:grid-cols-4">
                  <div>
                    <p className="text-xs text-slate-500">
                      {sold > 0 ? t.rsu.sellableShares : t.rsu.vestedShares}
                    </p>
                    <p className="font-semibold text-slate-900 tabular-nums">
                      {sold > 0
                        ? `${sellableShares} (${v.vestedShares}/${grant.totalShares})`
                        : `${v.vestedShares} / ${grant.totalShares}`}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">{t.rsu.avg30}</p>
                    <p className="font-semibold text-slate-900 tabular-nums">
                      {formatUSD(grant.grant30DayAvgUSD, 2)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">{t.rsu.currentPrice}</p>
                    <p className="font-semibold text-slate-900 tabular-nums">
                      {formatUSD(grant.currentPriceUSD, 2)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">{t.rsu.estNet}</p>
                    <p className="font-bold text-emerald-600 tabular-nums">
                      {formatMoney(nowTax.netTakeHomeILS, state.currency, fxRate)}
                    </p>
                  </div>
                </div>

                {/* Split breakdown */}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                  <span>
                    {t.rsu.ordinaryPortion}:{' '}
                    <strong className="tabular-nums text-slate-900">
                      {formatMoney(nowTax.ordinaryIncomeILS, state.currency, fxRate)}
                    </strong>
                  </span>
                  <span>
                    {t.rsu.capitalPortion}:{' '}
                    <strong className="tabular-nums text-indigo-700">
                      {formatMoney(nowTax.capitalGainILS, state.currency, fxRate)}
                    </strong>
                  </span>
                  <span>
                    {t.rsu.totalTax}:{' '}
                    <strong className="tabular-nums text-amber-700">
                      {formatMoney(nowTax.totalTaxILS, state.currency, fxRate)} (
                      {formatPct(nowTax.effectiveTaxRatePct)})
                    </strong>
                  </span>
                </div>

                {/* Early vs Wait comparison when locked */}
                {grant.track === '102_capital_gains' && !nowTax.is102Qualified && savingsILS > 1 && (
                  <div className="mt-4 flex flex-col gap-2 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="text-xs text-slate-700">
                      <span className="font-semibold text-emerald-800">
                        {t.rsu.potentialSavings}:
                      </span>{' '}
                      {t.rsu.sellEarly} ({formatMoney(nowTax.netTakeHomeILS, state.currency, fxRate)})
                      {' → '}
                      {t.rsu.sellAfter102} ({formatMoney(waitTax.netTakeHomeILS, state.currency, fxRate)})
                    </div>
                    <span className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white tabular-nums">
                      +{formatMoney(savingsILS, state.currency, fxRate)}
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Add/Edit Grant Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs">
          <form
            onSubmit={(e) => handleSave(e, false)}
            className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-lg font-bold text-slate-900">
                {editingId ? t.rsu.editGrant : t.rsu.addGrant.replace('+ ', '')}
              </h2>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              {/* Optional quick-pick from existing tickers when adding a new grant */}
              {!editingId && state.rsuGrants.length > 0 && (() => {
                const uniqueByTicker = Array.from(
                  new Map(state.rsuGrants.map((g) => [g.ticker.toUpperCase(), g])).values()
                );
                return (
                  <label className="block text-sm sm:col-span-2">
                    <LabelWithInfo
                      label={
                        state.language === 'he'
                          ? 'בחר מחברה קיימת (אופציונלי)'
                          : 'Copy from existing ticker (optional)'
                      }
                      tooltip={
                        state.language === 'he'
                          ? 'ממלא אוטומטית את הטיקר, שם החברה, סוג החברה, המסלול, לוח ההבשלה והמחיר הנוכחי ממענק שכבר שמרת.'
                          : 'Quickly pre-fills ticker, company name, company type, tax track, vesting schedule, and current price from an existing grant.'
                      }
                    />
                    <select
                      value={
                        uniqueByTicker.some(
                          (g) => g.ticker.toUpperCase() === form.ticker.toUpperCase()
                        )
                          ? form.ticker.toUpperCase()
                          : ''
                      }
                      onChange={(e) => {
                        const chosen = uniqueByTicker.find(
                          (g) => g.ticker.toUpperCase() === e.target.value
                        );
                        if (chosen) {
                          setForm((prev) => ({
                            ...prev,
                            ticker: chosen.ticker,
                            companyName: chosen.companyName,
                            companyType: chosen.companyType,
                            track: chosen.track,
                            vestingSchedule: chosen.vestingSchedule ?? DEFAULT_VESTING_SCHEDULE,
                            currentPriceUSD: chosen.currentPriceUSD,
                          }));
                          setFetchStatus('idle');
                        }
                      }}
                      className="mt-1 w-full rounded-xl border border-indigo-200 bg-indigo-50/50 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                    >
                      <option value="">
                        {state.language === 'he' ? '— חברה חדשה —' : '— Choose existing ticker —'}
                      </option>
                      {uniqueByTicker.map((g) => (
                        <option key={g.ticker} value={g.ticker.toUpperCase()}>
                          {g.ticker} — {g.companyName || g.ticker}
                        </option>
                      ))}
                    </select>
                  </label>
                );
              })()}

              {/* Ticker + Auto-fetch */}
              <div className="block text-sm">
                <LabelWithInfo
                  label={t.rsu.ticker}
                  tooltip={
                    state.language === 'he'
                      ? 'סימול המניה בבורסה (לדוגמה: GOOGL, AAPL, MSFT). משמש למשיכת שם החברה, מחיר נוכחי וממוצע 30 יום.'
                      : 'Stock ticker symbol (e.g., GOOGL, AAPL, MSFT). Used to fetch company name, current price, and 30-day average.'
                  }
                />
                <div className="mt-1 flex gap-2">
                  <input
                    required
                    type="text"
                    value={form.ticker}
                    onChange={(e) => {
                      const val = e.target.value.toUpperCase();
                      setForm((prev) => ({
                        ...prev,
                        ticker: val,
                      }));
                    }}
                    onBlur={() => {
                      if (form.ticker.trim()) void handleAutoFetch();
                    }}
                    placeholder="GOOGL"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm uppercase focus:border-indigo-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void handleAutoFetch()}
                    disabled={!form.ticker.trim() || fetchStatus === 'loading'}
                    className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-50"
                  >
                    {fetchStatus === 'loading' ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" />
                    )}
                    {fetchStatus === 'loading' ? t.rsu.fetching : t.rsu.fetchTicker}
                  </button>
                </div>
              </div>

              {/* Company Name (auto-filled, still editable) */}
              <label className="block text-sm">
                <LabelWithInfo
                  label={t.rsu.company}
                  tooltip={
                    state.language === 'he'
                      ? 'שם החברה המעניקה. מתמלא אוטומטית לפי הטיקר וניתן לעריכה ידנית.'
                      : 'Name of the granting company. Auto-filled from the ticker and can be edited manually.'
                  }
                />
                <input
                  type="text"
                  value={form.companyName}
                  onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                  placeholder={t.rsu.companyPlaceholder}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </label>

              {/* Auto-fetch status notice */}
              {fetchStatus !== 'idle' && fetchStatus !== 'loading' && (
                <div
                  className={`rounded-xl px-3 py-2 text-xs font-medium sm:col-span-2 ${
                    fetchStatus === 'ok'
                      ? 'bg-emerald-50 text-emerald-700'
                      : fetchStatus === 'partial'
                      ? 'bg-amber-50 text-amber-800'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {fetchStatus === 'ok'
                    ? t.rsu.fetchOk
                    : fetchStatus === 'partial'
                    ? t.rsu.fetchNameOnly
                    : t.rsu.fetchFailed}
                </div>
              )}

              {/* Grant Date (replaces separate Trustee Deposit Date) */}
              <label className="block text-sm">
                <LabelWithInfo
                  label={t.rsu.grantDate}
                  tooltip={
                    state.language === 'he'
                      ? 'תאריך הענקת ה-RSU. קובע את תחילת ספירת 24 החודשים לסעיף 102 ואת חישוב ממוצע 30 ימי המסחר שלפניו.'
                      : 'The RSU grant date. Starts the 24-month Section 102 holding clock and anchors the 30-day average price before grant.'
                  }
                />
                <input
                  required
                  type="date"
                  value={form.grantDate}
                  onChange={(e) => {
                    const nextDate = e.target.value;
                    setForm((prev) => ({
                      ...prev,
                      grantDate: nextDate,
                      trusteeDepositDate: nextDate,
                    }));
                  }}
                  onBlur={() => {
                    if (form.ticker.trim() && form.companyType === 'public') {
                      void handleAutoFetch(form.ticker, form.grantDate);
                    }
                  }}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </label>

              {/* Total Shares */}
              <label className="block text-sm">
                <LabelWithInfo
                  label={t.rsu.totalShares}
                  tooltip={
                    state.language === 'he'
                      ? 'סך כל המניות שהוענקו במענק זה (מבושלות ולא מבושלות יחד).'
                      : 'Total number of shares granted in this award (vested + unvested combined).'
                  }
                />
                <input
                  required
                  type="number"
                  min={0}
                  step="any"
                  value={form.totalShares}
                  onChange={(e) => setForm({ ...form, totalShares: Number(e.target.value) })}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-indigo-500 focus:outline-none"
                />
              </label>

              {/* Optional Vesting Start Date (separate from Grant Date for Section 102 clock) */}
              <label className="block text-sm">
                <LabelWithInfo
                  label={t.rsu.vestingStartDate}
                  tooltip={
                    state.language === 'he'
                      ? 'אופציונלי. אם לוח ההבשלה מתחיל בתאריך שונה מתאריך ההענקה (למשל מוקדם יותר), הזן כאן. ספירת 102 תישאר לפי תאריך ההענקה.'
                      : 'Optional. Set if vesting starts on a different date than the grant date (e.g., earlier). Section 102 still uses the grant date.'
                  }
                />
                <input
                  type="date"
                  value={form.vestingStartDate ?? ''}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      vestingStartDate: e.target.value,
                    }))
                  }
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
                <span className="mt-1 block text-[11px] text-slate-500">{t.rsu.vestingStartHint}</span>
              </label>

              {/* Optional Already Sold Shares */}
              <label className="block text-sm">
                <LabelWithInfo
                  label={t.rsu.soldShares}
                  tooltip={
                    state.language === 'he'
                      ? 'כמות המניות שכבר מכרת בעבר ממענק זה. מופחתת מהמניות המבושלות לחישוב הכמות שנותרה למכירה.'
                      : 'Number of shares from this grant that you have already sold. Subtracted from vested shares to compute sellable shares.'
                  }
                />
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={form.soldShares ?? 0}
                  onChange={(e) =>
                    setForm({ ...form, soldShares: Math.max(0, Number(e.target.value)) })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-indigo-500 focus:outline-none"
                />
              </label>

              {/* Vesting Schedule Profile */}
              <label className="block text-sm sm:col-span-2">
                <LabelWithInfo
                  label={t.rsu.vestingSchedule}
                  tooltip={
                    state.language === 'he'
                      ? 'פרופיל ההבשלה של המענק (צוק ותדירות). מחושב אוטומטית כל רבעון/חודש/שנה מתאריך תחילת ההבשלה.'
                      : 'Vesting profile (cliff and frequency). Events are anchored directly to the vesting start / grant date.'
                  }
                />
                <select
                  value={form.vestingSchedule ?? DEFAULT_VESTING_SCHEDULE}
                  onChange={(e) =>
                    setForm({ ...form, vestingSchedule: e.target.value as VestingScheduleId })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                >
                  {VESTING_PROFILES.map((p) => (
                    <option key={p.id} value={p.id}>
                      {state.language === 'he' ? p.labelHe : p.labelEn}
                    </option>
                  ))}
                </select>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600">
                  <span>
                    {t.rsu.vestingPreview}:{' '}
                    <strong className="tabular-nums text-emerald-700">
                      {vestingPreview.vestedShares} {t.rsu.vestedShares}
                    </strong>{' '}
                    ·{' '}
                    <strong className="tabular-nums text-indigo-700">
                      {previewSellable} {t.rsu.sellableShares}
                    </strong>{' '}
                    ·{' '}
                    <strong className="tabular-nums text-slate-700">
                      {vestingPreview.unvestedShares} {t.rsu.unvestedShares}
                    </strong>
                  </span>
                  <span>
                    {vestingPreview.isFullyVested
                      ? t.rsu.fullyVested
                      : vestingPreview.nextVestDateISO
                      ? `${t.rsu.nextVest}: ${formatDate(
                          vestingPreview.nextVestDateISO,
                          state.language
                        )}`
                      : ''}
                  </span>
                </div>
              </label>

              <label className="block text-sm">
                <LabelWithInfo
                  label={t.rsu.companyType}
                  tooltip={
                    state.language === 'he'
                      ? 'ציבורית (ברירת מחדל): חלק ההטבה הפירותי מבוסס על ממוצע 30 יום לפני ההענקה. פרטית: כל הסכום כרווח הון לאחר 24 חודש.'
                      : 'Public (default): ordinary income portion uses the 30-day avg before grant. Private: treated as capital gain after 24 months.'
                  }
                />
                <select
                  value={form.companyType}
                  onChange={(e) =>
                    setForm({ ...form, companyType: e.target.value as CompanyType })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                >
                  <option value="public">{t.rsu.public}</option>
                  <option value="private">{t.rsu.private}</option>
                </select>
              </label>

              <label className="block text-sm">
                <LabelWithInfo
                  label={t.rsu.track}
                  tooltip={
                    state.language === 'he'
                      ? 'מסלול המיסוי הישראלי של המענק. מסלול רווח הון 102 מעניק מס של 25% על עליית הערך לאחר 24 חודשים מהענקה.'
                      : 'Israeli tax track for this grant. Section 102 Capital Gains taxes appreciation at 25% after a 24-month holding period.'
                  }
                />
                <select
                  value={form.track}
                  onChange={(e) => setForm({ ...form, track: e.target.value as RsuTrack })}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                >
                  <option value="102_capital_gains">{t.rsu.track102CG}</option>
                  <option value="102_ordinary">{t.rsu.track102Ord}</option>
                  <option value="non_102">{t.rsu.trackNon102}</option>
                </select>
              </label>

              <label className="block text-sm">
                <LabelWithInfo
                  label={t.rsu.avg30}
                  tooltip={
                    state.language === 'he'
                      ? 'מחיר הסגירה הממוצע ב-30 ימי המסחר שלפני תאריך ההענקה (בדולר). לפי סעיף 102(ב)(3), זהו החלק הממוסה כהכנסת עבודה.'
                      : 'Average closing price over the 30 trading days strictly before the grant date (USD). Under Section 102(b)(3), taxed as ordinary income.'
                  }
                />
                <input
                  required
                  type="number"
                  min={0}
                  step="0.01"
                  disabled={form.companyType === 'private'}
                  value={form.grant30DayAvgUSD}
                  onChange={(e) => setForm({ ...form, grant30DayAvgUSD: Number(e.target.value) })}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums disabled:bg-slate-100 disabled:text-slate-400 focus:border-indigo-500 focus:outline-none"
                />
              </label>

              <label className="block text-sm">
                <LabelWithInfo
                  label={t.rsu.currentPrice}
                  tooltip={
                    state.language === 'he'
                      ? 'מחיר השוק הנוכחי למניה בדולר. נמשך אוטומטית לפי הטיקר וניתן לעדכון ידני.'
                      : 'Current market price per share in USD. Auto-fetched from the ticker and editable manually.'
                  }
                />
                <input
                  required
                  type="number"
                  min={0}
                  step="0.01"
                  value={form.currentPriceUSD}
                  onChange={(e) => setForm({ ...form, currentPriceUSD: Number(e.target.value) })}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-indigo-500 focus:outline-none"
                />
              </label>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                {t.rsu.cancel}
              </button>
              {!editingId && (
                <button
                  type="button"
                  onClick={(e) => handleSave(e, true)}
                  className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2 text-sm font-semibold text-indigo-700 hover:bg-indigo-100"
                >
                  {t.rsu.saveAndAddAnother}
                </button>
              )}
              <button
                type="submit"
                className="rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
              >
                {t.rsu.save}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={pendingDeleteGrant !== null}
        title={state.language === 'he' ? 'מחיקת מענק RSU?' : 'Delete RSU Grant?'}
        message={
          pendingDeleteGrant
            ? state.language === 'he'
              ? `האם אתה בטוח שברצונך למחוק את מענק ${pendingDeleteGrant.ticker} מתאריך ${formatDate(pendingDeleteGrant.grantDate, state.language)}? פעולה זו אינה הפיכה.`
              : `Are you sure you want to delete the ${pendingDeleteGrant.ticker} grant from ${formatDate(pendingDeleteGrant.grantDate, state.language)}? This action cannot be undone.`
            : ''
        }
        confirmLabel={t.rsu.delete}
        cancelLabel={t.rsu.cancel}
        onCancel={() => setPendingDeleteGrant(null)}
        onConfirm={() => {
          if (pendingDeleteGrant) {
            onDeleteGrant(pendingDeleteGrant.id);
          }
          setPendingDeleteGrant(null);
        }}
      />
    </div>
  );
}
