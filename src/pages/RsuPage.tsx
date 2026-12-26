import { useState } from 'react';
import { CheckCircle2, Clock, Pencil, Plus, Trash2, X } from 'lucide-react';
import { calculateRsuSaleTax, getUnlockDateISO } from '../engine/taxEngine';
import type { AppState, CompanyType, RsuGrant, RsuTrack } from '../engine/types';
import { getTranslations } from '../i18n/translations';
import { formatDate, formatMoney, formatPct, formatUSD } from '../utils/format';

interface RsuPageProps {
  state: AppState;
  fxRate: number;
  onAddGrant: (grant: RsuGrant) => void;
  onUpdateGrant: (grant: RsuGrant) => void;
  onDeleteGrant: (id: string) => void;
}

const emptyGrantForm = (): Omit<RsuGrant, 'id'> => {
  const today = new Date().toISOString().slice(0, 10);
  return {
    ticker: '',
    companyName: '',
    grantDate: today,
    trusteeDepositDate: today,
    companyType: 'public', // user confirmed default: public
    track: '102_capital_gains',
    totalShares: 100,
    vestedShares: 100,
    grant30DayAvgUSD: 100,
    currentPriceUSD: 120,
    notes: '',
  };
};

export function RsuPage({ state, fxRate, onAddGrant, onUpdateGrant, onDeleteGrant }: RsuPageProps) {
  const t = getTranslations(state.language);
  const todayISO = new Date().toISOString().slice(0, 10);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState<Omit<RsuGrant, 'id'>>(emptyGrantForm());

  const openNew = () => {
    setEditingId(null);
    setForm(emptyGrantForm());
    setShowModal(true);
  };

  const openEdit = (g: RsuGrant) => {
    setEditingId(g.id);
    const { id: _id, ...rest } = g;
    setForm(rest);
    setShowModal(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned: RsuGrant = {
      ...form,
      id: editingId ?? `rsu-${Date.now()}`,
      ticker: form.ticker.trim().toUpperCase() || 'RSU',
      trusteeDepositDate: form.trusteeDepositDate || form.grantDate,
      totalShares: Math.max(0, Number(form.totalShares) || 0),
      vestedShares: Math.max(0, Number(form.vestedShares) || 0),
      grant30DayAvgUSD: Math.max(0, Number(form.grant30DayAvgUSD) || 0),
      currentPriceUSD: Math.max(0, Number(form.currentPriceUSD) || 0),
    };
    if (editingId) onUpdateGrant(cleaned);
    else onAddGrant(cleaned);
    setShowModal(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">{t.rsu.title}</h1>
          <p className="mt-1 text-sm text-slate-500">{t.rsu.subtitle}</p>
        </div>
        <button
          onClick={openNew}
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
            const nowTax = calculateRsuSaleTax({
              grant,
              sharesToSell: grant.vestedShares,
              salePriceUSD: grant.currentPriceUSD,
              fxRate,
              saleDateISO: todayISO,
              salary: state.salary,
              config: state.taxConfig,
            });
            const waitTax = calculateRsuSaleTax({
              grant,
              sharesToSell: grant.vestedShares,
              salePriceUSD: grant.currentPriceUSD,
              fxRate,
              saleDateISO: todayISO,
              salary: state.salary,
              config: state.taxConfig,
              force102Qualified: true,
            });
            const progressPct = Math.min(100, (nowTax.monthsHeld / state.taxConfig.section102HoldingMonths) * 100);
            const unlockISO = getUnlockDateISO(
              grant.trusteeDepositDate || grant.grantDate,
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
                      {grant.companyName || grant.ticker} · {t.rsu.grantDate}:{' '}
                      {formatDate(grant.grantDate, state.language)}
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
                      onClick={() => onDeleteGrant(grant.id)}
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
                        {t.rsu.held}: {nowTax.monthsHeld}/{state.taxConfig.section102HoldingMonths} mo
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
                    <p className="text-xs text-slate-500">{t.rsu.vestedShares}</p>
                    <p className="font-semibold text-slate-900 tabular-nums">
                      {grant.vestedShares} / {grant.totalShares}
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
                      <span className="font-semibold text-emerald-800">{t.rsu.potentialSavings}:</span>{' '}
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
            onSubmit={handleSave}
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl"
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
              <label className="block text-sm">
                <span className="font-medium text-slate-700">{t.rsu.ticker}</span>
                <input
                  required
                  type="text"
                  value={form.ticker}
                  onChange={(e) => setForm({ ...form, ticker: e.target.value })}
                  placeholder="GOOGL"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </label>

              <label className="block text-sm">
                <span className="font-medium text-slate-700">{t.rsu.company}</span>
                <input
                  type="text"
                  value={form.companyName}
                  onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                  placeholder="Alphabet Inc."
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </label>

              <label className="block text-sm">
                <span className="font-medium text-slate-700">{t.rsu.grantDate}</span>
                <input
                  required
                  type="date"
                  value={form.grantDate}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      grantDate: e.target.value,
                      trusteeDepositDate: e.target.value,
                    })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </label>

              <label className="block text-sm">
                <span className="font-medium text-slate-700">{t.rsu.depositDate}</span>
                <input
                  type="date"
                  value={form.trusteeDepositDate}
                  onChange={(e) => setForm({ ...form, trusteeDepositDate: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </label>

              <label className="block text-sm">
                <span className="font-medium text-slate-700">{t.rsu.companyType}</span>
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
                <span className="font-medium text-slate-700">{t.rsu.track}</span>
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
                <span className="font-medium text-slate-700">{t.rsu.totalShares}</span>
                <input
                  required
                  type="number"
                  min={0}
                  step="any"
                  value={form.totalShares}
                  onChange={(e) => setForm({ ...form, totalShares: Number(e.target.value) })}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </label>

              <label className="block text-sm">
                <span className="font-medium text-slate-700">{t.rsu.vestedShares}</span>
                <input
                  required
                  type="number"
                  min={0}
                  step="any"
                  value={form.vestedShares}
                  onChange={(e) => setForm({ ...form, vestedShares: Number(e.target.value) })}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </label>

              <label className="block text-sm">
                <span className="font-medium text-slate-700">{t.rsu.avg30}</span>
                <input
                  required
                  type="number"
                  min={0}
                  step="0.01"
                  disabled={form.companyType === 'private'}
                  value={form.grant30DayAvgUSD}
                  onChange={(e) => setForm({ ...form, grant30DayAvgUSD: Number(e.target.value) })}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100 disabled:text-slate-400 focus:border-indigo-500 focus:outline-none"
                />
              </label>

              <label className="block text-sm">
                <span className="font-medium text-slate-700">{t.rsu.currentPrice}</span>
                <input
                  required
                  type="number"
                  min={0}
                  step="0.01"
                  value={form.currentPriceUSD}
                  onChange={(e) => setForm({ ...form, currentPriceUSD: Number(e.target.value) })}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </label>
            </div>

            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                {t.rsu.cancel}
              </button>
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
    </div>
  );
}
