import { useState } from 'react';
import { Save, Trash2 } from 'lucide-react';
import { calculateEsppTax } from '../engine/taxEngine';
import type { AppState, EsppLot } from '../engine/types';
import { getTranslations } from '../i18n/translations';
import { formatDate, formatILS, formatMoney, formatPct, formatUSD } from '../utils/format';

interface EsppPageProps {
  state: AppState;
  fxRate: number;
  onAddLot: (lot: EsppLot) => void;
  onDeleteLot: (id: string) => void;
}

export function EsppPage({ state, fxRate, onAddLot, onDeleteLot }: EsppPageProps) {
  const t = getTranslations(state.language);
  const [ticker, setTicker] = useState('GOOGL');
  const [monthlySalaryILS, setMonthlySalaryILS] = useState(state.salary.monthlyGrossSalaryILS);
  const [contributionPct, setContributionPct] = useState(10);
  const [offeringMonths, setOfferingMonths] = useState(6);
  const [discountPct, setDiscountPct] = useState(15);
  const [hasLookback, setHasLookback] = useState(true);
  const [startFMV, setStartFMV] = useState(165);
  const [purchaseFMV, setPurchaseFMV] = useState(184);
  const [salePrice, setSalePrice] = useState(196.4);

  const sim = calculateEsppTax({
    monthlySalaryILS,
    contributionPct,
    offeringMonths,
    discountRate: discountPct / 100,
    hasLookback,
    offeringStartFMVUSD: startFMV,
    purchaseDateFMVUSD: purchaseFMV,
    salePriceUSD: salePrice,
    fxAtPurchase: fxRate,
    fxAtSale: fxRate,
    salary: state.salary,
    config: state.taxConfig,
  });

  const quickSale = calculateEsppTax({
    monthlySalaryILS,
    contributionPct,
    offeringMonths,
    discountRate: discountPct / 100,
    hasLookback,
    offeringStartFMVUSD: startFMV,
    purchaseDateFMVUSD: purchaseFMV,
    salePriceUSD: purchaseFMV,
    fxAtPurchase: fxRate,
    fxAtSale: fxRate,
    salary: state.salary,
    config: state.taxConfig,
  });

  const holdGrowth = calculateEsppTax({
    monthlySalaryILS,
    contributionPct,
    offeringMonths,
    discountRate: discountPct / 100,
    hasLookback,
    offeringStartFMVUSD: startFMV,
    purchaseDateFMVUSD: purchaseFMV,
    salePriceUSD: purchaseFMV * 1.1,
    fxAtPurchase: fxRate,
    fxAtSale: fxRate,
    salary: state.salary,
    config: state.taxConfig,
    holdMonthsAfterPurchase: 12,
  });

  const handleSaveLot = () => {
    const today = new Date();
    const start = new Date(today.getFullYear(), today.getMonth() - offeringMonths, today.getDate());
    const lot: EsppLot = {
      id: `espp-${Date.now()}`,
      ticker: ticker.trim().toUpperCase() || 'ESPP',
      offeringStartDate: start.toISOString().slice(0, 10),
      purchaseDate: today.toISOString().slice(0, 10),
      offeringMonths,
      monthlySalarySnapshotILS: monthlySalaryILS,
      contributionPct,
      discountRate: discountPct / 100,
      hasLookback,
      offeringStartFMVUSD: startFMV,
      purchaseDateFMVUSD: purchaseFMV,
      currentPriceUSD: salePrice,
      fxAtPurchase: fxRate,
      sharesPurchased: sim.sharesPurchased,
      purchasePriceUSD: sim.purchasePriceUSD,
      actualCostILS: sim.actualCostILS,
      refundILS: sim.refundILS,
    };
    onAddLot(lot);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">{t.espp.title}</h1>
        <p className="mt-1 text-sm text-slate-500">{t.espp.subtitle}</p>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Inputs Card */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">{t.espp.calcTitle}</h2>
            <button
              onClick={handleSaveLot}
              className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-teal-700"
            >
              <Save className="h-3.5 w-3.5" />
              {t.espp.saveLot}
            </button>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="block text-sm">
              <span className="font-medium text-slate-700">{t.espp.ticker}</span>
              <input
                type="text"
                value={ticker}
                onChange={(e) => setTicker(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
              />
            </label>

            <label className="block text-sm">
              <span className="font-medium text-slate-700">{t.espp.monthlySalary}</span>
              <input
                type="number"
                min={0}
                value={monthlySalaryILS}
                onChange={(e) => setMonthlySalaryILS(Math.max(0, Number(e.target.value)))}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-teal-500 focus:outline-none"
              />
            </label>

            <label className="block text-sm sm:col-span-2">
              <div className="flex items-center justify-between">
                <span className="font-medium text-slate-700">{t.espp.contributionPct}</span>
                <span className="rounded-md bg-teal-50 px-2 py-0.5 text-xs font-bold text-teal-700 tabular-nums">
                  {contributionPct}%
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={20}
                value={contributionPct}
                onChange={(e) => setContributionPct(Number(e.target.value))}
                className="mt-2 w-full"
              />
            </label>

            <label className="block text-sm">
              <span className="font-medium text-slate-700">{t.espp.offeringMonths}</span>
              <select
                value={offeringMonths}
                onChange={(e) => setOfferingMonths(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
              >
                <option value={3}>3</option>
                <option value={6}>6</option>
                <option value={12}>12</option>
                <option value={18}>18</option>
                <option value={24}>24</option>
              </select>
            </label>

            <label className="block text-sm">
              <span className="font-medium text-slate-700">{t.espp.discountRate}</span>
              <input
                type="number"
                min={0}
                max={50}
                step={0.5}
                value={discountPct}
                onChange={(e) => setDiscountPct(Math.max(0, Math.min(50, Number(e.target.value))))}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-teal-500 focus:outline-none"
              />
            </label>

            <div className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2.5 sm:col-span-2">
              <span className="text-sm font-medium text-slate-700">{t.espp.lookback}</span>
              <button
                type="button"
                onClick={() => setHasLookback(!hasLookback)}
                className={`rounded-full px-3 py-1 text-xs font-bold transition ${
                  hasLookback
                    ? 'bg-teal-600 text-white'
                    : 'bg-slate-200 text-slate-600'
                }`}
              >
                {hasLookback ? t.espp.on : t.espp.off}
              </button>
            </div>

            <label className="block text-sm">
              <span className="font-medium text-slate-700">{t.espp.startFMV}</span>
              <input
                type="number"
                min={0}
                step="0.01"
                value={startFMV}
                onChange={(e) => setStartFMV(Math.max(0, Number(e.target.value)))}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-teal-500 focus:outline-none"
              />
            </label>

            <label className="block text-sm">
              <span className="font-medium text-slate-700">{t.espp.purchaseFMV}</span>
              <input
                type="number"
                min={0}
                step="0.01"
                value={purchaseFMV}
                onChange={(e) => setPurchaseFMV(Math.max(0, Number(e.target.value)))}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-teal-500 focus:outline-none"
              />
            </label>

            <label className="block text-sm sm:col-span-2">
              <span className="font-medium text-slate-700">{t.espp.salePrice}</span>
              <input
                type="number"
                min={0}
                step="0.01"
                value={salePrice}
                onChange={(e) => setSalePrice(Math.max(0, Number(e.target.value)))}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-teal-500 focus:outline-none"
              />
            </label>
          </div>
        </div>

        {/* Receipt Breakdown Card */}
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <div>
            <h2 className="text-base font-semibold text-slate-900">{t.espp.resultTitle}</h2>
            <div className="mt-4 grid grid-cols-2 gap-4 text-sm sm:grid-cols-3">
              <div>
                <p className="text-xs text-slate-500">{t.espp.totalContribution}</p>
                <p className="mt-0.5 font-semibold text-slate-900 tabular-nums">
                  {formatILS(sim.totalContributionILS)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">{t.espp.effectivePurchase}</p>
                <p className="mt-0.5 font-semibold text-slate-900 tabular-nums">
                  {formatUSD(sim.purchasePriceUSD, 2)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">{t.espp.sharesWhole}</p>
                <p className="mt-0.5 font-bold text-teal-700 tabular-nums">{sim.sharesPurchased}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">{t.espp.refundCash}</p>
                <p className="mt-0.5 font-medium text-slate-700 tabular-nums">
                  {formatILS(sim.refundILS, 2)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">{t.espp.discountOrdinary}</p>
                <p className="mt-0.5 font-semibold text-amber-700 tabular-nums">
                  {formatMoney(sim.discountBenefitILS, state.currency, fxRate)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">
                  {sim.capitalLossILS > 0 ? t.espp.capitalLoss : t.espp.postPurchaseGain}
                </p>
                <p className="mt-0.5 font-semibold text-indigo-700 tabular-nums">
                  {sim.capitalLossILS > 0
                    ? `-${formatMoney(sim.capitalLossILS, state.currency, fxRate)}`
                    : formatMoney(sim.capitalGainILS, state.currency, fxRate)}
                </p>
              </div>
            </div>

            <div className="mt-5 rounded-xl bg-slate-50 p-4 space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-600">{t.overview.incomeTaxLabel}</span>
                <span className="font-medium tabular-nums">
                  {formatMoney(sim.incomeTaxOnDiscountILS, state.currency, fxRate)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">{t.overview.blLabel}</span>
                <span className="font-medium tabular-nums">
                  {formatMoney(sim.bituachLeumiILS, state.currency, fxRate)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">{t.overview.cgtLabel}</span>
                <span className="font-medium tabular-nums">
                  {formatMoney(sim.capitalGainsTaxILS, state.currency, fxRate)}
                </span>
              </div>
              {sim.masYesefILS > 0 && (
                <div className="flex justify-between">
                  <span className="text-slate-600">{t.overview.masYesefLabel}</span>
                  <span className="font-medium tabular-nums text-red-600">
                    {formatMoney(sim.masYesefILS, state.currency, fxRate)}
                  </span>
                </div>
              )}
              <div className="flex justify-between border-t border-slate-200 pt-2 font-semibold">
                <span className="text-slate-800">{t.espp.estimatedTaxes}</span>
                <span className="tabular-nums text-amber-700">
                  {formatMoney(sim.totalTaxILS, state.currency, fxRate)}
                </span>
              </div>
            </div>
          </div>

          <div className="mt-5 flex items-end justify-between border-t border-slate-100 pt-4">
            <div>
              <p className="text-xs font-medium text-slate-500">{t.espp.netProfit}</p>
              <p
                className={`text-3xl font-bold tabular-nums ${
                  sim.netProfitILS >= 0 ? 'text-emerald-600' : 'text-red-600'
                }`}
              >
                {formatMoney(sim.netProfitILS, state.currency, fxRate)}
              </p>
            </div>
            <div className="text-end">
              <p className="text-xs font-medium text-slate-500">{t.espp.roi}</p>
              <p className="text-2xl font-bold text-teal-600 tabular-nums">
                {formatPct(sim.roiPct)}
              </p>
              <p className="text-xs text-slate-500 tabular-nums">
                {formatPct(sim.annualizedRoiPct)} {t.espp.annualized}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Quick Sale vs Hold comparison */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-teal-700">
            {t.espp.quickSale}
          </p>
          <div className="mt-2 flex items-baseline justify-between">
            <p className="text-2xl font-bold text-slate-900 tabular-nums">
              {formatMoney(quickSale.netProfitILS, state.currency, fxRate)}
            </p>
            <span className="rounded-full bg-teal-50 px-2.5 py-1 text-xs font-bold text-teal-700 tabular-nums">
              {formatPct(quickSale.roiPct)} ROI
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-indigo-700">
            {t.espp.holdMore}
          </p>
          <div className="mt-2 flex items-baseline justify-between">
            <p className="text-2xl font-bold text-emerald-600 tabular-nums">
              {formatMoney(holdGrowth.netProfitILS, state.currency, fxRate)}
            </p>
            <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-bold text-indigo-700 tabular-nums">
              {formatPct(holdGrowth.roiPct)} ROI
            </span>
          </div>
        </div>
      </div>

      {/* Saved Lots Table */}
      <div className="rounded-2xl border border-slate-200/80 bg-white shadow-xs">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="text-base font-semibold text-slate-900">{t.espp.savedLots}</h2>
        </div>
        {state.esppLots.length === 0 ? (
          <p className="p-6 text-center text-sm text-slate-500">{t.espp.noLots}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] text-start text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-xs font-medium text-slate-500">
                  <th className="px-5 py-3 text-start">{t.espp.ticker}</th>
                  <th className="px-5 py-3 text-start">{t.overview.date}</th>
                  <th className="px-5 py-3 text-end">{t.espp.sharesWhole}</th>
                  <th className="px-5 py-3 text-end">{t.espp.effectivePurchase}</th>
                  <th className="px-5 py-3 text-end">{t.espp.refundCash}</th>
                  <th className="px-5 py-3 text-end">{t.espp.delete}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {state.esppLots.map((lot) => (
                  <tr key={lot.id}>
                    <td className="px-5 py-3 font-semibold text-slate-900">{lot.ticker}</td>
                    <td className="px-5 py-3 text-slate-600">
                      {formatDate(lot.purchaseDate, state.language)}
                    </td>
                    <td className="px-5 py-3 text-end tabular-nums text-slate-900">
                      {lot.sharesPurchased}
                    </td>
                    <td className="px-5 py-3 text-end tabular-nums text-slate-700">
                      {formatUSD(lot.purchasePriceUSD, 2)}
                    </td>
                    <td className="px-5 py-3 text-end tabular-nums text-slate-600">
                      {formatILS(lot.refundILS, 2)}
                    </td>
                    <td className="px-5 py-3 text-end">
                      <button
                        onClick={() => onDeleteLot(lot.id)}
                        className="rounded-lg p-1.5 text-slate-400 transition hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
