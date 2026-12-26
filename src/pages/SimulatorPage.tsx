import { useState } from 'react';
import { calculateEsppTax, calculateRsuSaleTax } from '../engine/taxEngine';
import { calculateVesting, DEFAULT_VESTING_SCHEDULE } from '../engine/vesting';
import type { AppState } from '../engine/types';
import { getTranslations } from '../i18n/translations';
import { formatMoney, formatPct, formatSecondaryMoney } from '../utils/format';

interface SimulatorPageProps {
  state: AppState;
  fxRate: number;
}

export function SimulatorPage({ state, fxRate }: SimulatorPageProps) {
  const t = getTranslations(state.language);
  const todayISO = new Date().toISOString().slice(0, 10);

  const sharesWord = state.language === 'he' ? 'מניות' : 'shares';
  const sources = [
    ...state.rsuGrants.map((raw) => {
      const v = calculateVesting(
        raw.vestingStartDate || raw.grantDate,
        raw.totalShares,
        raw.vestingSchedule ?? DEFAULT_VESTING_SCHEDULE,
        todayISO
      );
      const sellableShares = Math.max(0, v.vestedShares - (raw.soldShares || 0));
      const g = { ...raw, vestedShares: sellableShares };
      return {
        key: `rsu:${g.id}`,
        type: 'rsu' as const,
        label: `RSU · ${g.ticker} (${sellableShares} ${sharesWord})`,
        maxShares: sellableShares,
        defaultPrice: g.currentPriceUSD,
        grant: g,
      };
    }),
    ...state.esppLots.map((l) => ({
      key: `espp:${l.id}`,
      type: 'espp' as const,
      label: `ESPP · ${l.ticker} (${l.sharesPurchased} ${sharesWord})`,
      maxShares: l.sharesPurchased,
      defaultPrice: l.currentPriceUSD,
      lot: l,
    })),
  ];

  const [selectedKey, setSelectedKey] = useState(sources[0]?.key ?? '');
  const active = sources.find((s) => s.key === selectedKey) ?? sources[0];

  const [sharesToSell, setSharesToSell] = useState(active?.maxShares ?? 0);
  const [salePriceUSD, setSalePriceUSD] = useState(active?.defaultPrice ?? 150);
  const [withdrawalFeeUSD, setWithdrawalFeeUSD] = useState(state.defaultWithdrawalFeeUSD);
  const [force102, setForce102] = useState(false);

  const handleSelectChange = (key: string) => {
    setSelectedKey(key);
    const next = sources.find((s) => s.key === key);
    if (next) {
      setSharesToSell(next.maxShares);
      setSalePriceUSD(next.defaultPrice);
      setForce102(false);
    }
  };

  if (!active) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold text-slate-900">{t.simulator.title}</h1>
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          {t.rsu.empty}
        </div>
      </div>
    );
  }

  let grossILS = 0;
  let incomeTaxILS = 0;
  let blILS = 0;
  let cgtILS = 0;
  let masYesefILS = 0;
  let feeILS = 0;
  let netILS = 0;
  let effectivePct = 0;
  let earlyCompare: { earlyNet: number; waitNet: number } | null = null;

  if (active.type === 'rsu') {
    const r = calculateRsuSaleTax({
      grant: active.grant,
      sharesToSell: Math.min(sharesToSell, active.maxShares),
      salePriceUSD,
      fxRate,
      saleDateISO: todayISO,
      salary: state.salary,
      config: state.taxConfig,
      force102Qualified: force102 ? true : undefined,
      withdrawalFeeUSD,
    });
    grossILS = r.grossProceedsILS;
    incomeTaxILS = r.incomeTaxOnOrdinaryILS;
    blILS = r.bituachLeumiILS;
    cgtILS = r.capitalGainsTaxILS;
    masYesefILS = r.masYesefILS;
    feeILS = r.withdrawalFeeILS;
    netILS = r.netTakeHomeILS;
    effectivePct = r.effectiveTaxRatePct;

    if (active.grant.track === '102_capital_gains' && r.monthsRemainingTo102 > 0) {
      const early = calculateRsuSaleTax({
        grant: active.grant,
        sharesToSell: Math.min(sharesToSell, active.maxShares),
        salePriceUSD,
        fxRate,
        saleDateISO: todayISO,
        salary: state.salary,
        config: state.taxConfig,
        force102Qualified: false,
        withdrawalFeeUSD,
      });
      const wait = calculateRsuSaleTax({
        grant: active.grant,
        sharesToSell: Math.min(sharesToSell, active.maxShares),
        salePriceUSD,
        fxRate,
        saleDateISO: todayISO,
        salary: state.salary,
        config: state.taxConfig,
        force102Qualified: true,
        withdrawalFeeUSD,
      });
      earlyCompare = { earlyNet: early.netTakeHomeILS, waitNet: wait.netTakeHomeILS };
    }
  } else {
    const lot = active.lot;
    const ratio = lot.sharesPurchased > 0 ? Math.min(sharesToSell, lot.sharesPurchased) / lot.sharesPurchased : 0;
    const e = calculateEsppTax({
      monthlySalaryILS: lot.monthlySalarySnapshotILS * ratio,
      contributionPct: lot.contributionPct,
      offeringMonths: lot.offeringMonths,
      discountRate: lot.discountRate,
      hasLookback: lot.hasLookback,
      offeringStartFMVUSD: lot.offeringStartFMVUSD,
      purchaseDateFMVUSD: lot.purchaseDateFMVUSD,
      salePriceUSD,
      fxAtPurchase: lot.fxAtPurchase,
      fxAtSale: fxRate,
      salary: state.salary,
      config: state.taxConfig,
      withdrawalFeeUSD,
    });
    grossILS = e.grossSaleILS;
    incomeTaxILS = e.incomeTaxOnDiscountILS;
    blILS = e.bituachLeumiILS;
    cgtILS = e.capitalGainsTaxILS;
    masYesefILS = e.masYesefILS;
    feeILS = e.withdrawalFeeILS;
    netILS = e.netProceedsILS;
    effectivePct = e.effectiveTaxRatePct;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">{t.simulator.title}</h1>
        <p className="mt-1 text-sm text-slate-500">{t.simulator.subtitle}</p>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Controls */}
        <div className="space-y-5 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <label className="block text-sm">
            <span className="font-medium text-slate-700">{t.simulator.selectSource}</span>
            <select
              value={active.key}
              onChange={(e) => handleSelectChange(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm focus:border-indigo-500 focus:outline-none"
            >
              {sources.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>

          <label className="block text-sm">
            <div className="flex items-center justify-between">
              <span className="font-medium text-slate-700">{t.simulator.sharesToSell}</span>
              <span className="font-bold text-indigo-700 tabular-nums">
                {Math.min(sharesToSell, active.maxShares)} / {active.maxShares}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={active.maxShares}
              step={1}
              value={Math.min(sharesToSell, active.maxShares)}
              onChange={(e) => setSharesToSell(Number(e.target.value))}
              className="mt-2 w-full"
            />
          </label>

          <label className="block text-sm">
            <span className="font-medium text-slate-700">{t.simulator.salePrice}</span>
            <input
              type="number"
              min={0}
              step="0.01"
              value={salePriceUSD}
              onChange={(e) => setSalePriceUSD(Math.max(0, Number(e.target.value)))}
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-indigo-500 focus:outline-none"
            />
          </label>

          <label className="block text-sm">
            <span className="font-medium text-slate-700">{t.simulator.withdrawalFee}</span>
            <input
              type="number"
              min={0}
              step={1}
              value={withdrawalFeeUSD}
              onChange={(e) => setWithdrawalFeeUSD(Math.max(0, Number(e.target.value)))}
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-indigo-500 focus:outline-none"
            />
            <span className="mt-1 block text-xs text-slate-500">{t.simulator.feeNote}</span>
          </label>

          {active.type === 'rsu' && active.grant.track === '102_capital_gains' && (
            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 px-3.5 py-3">
              <span className="text-sm font-medium text-slate-700">{t.simulator.force102}</span>
              <input
                type="checkbox"
                checked={force102}
                onChange={(e) => setForce102(e.target.checked)}
                className="h-4 w-4 rounded accent-indigo-600"
              />
            </label>
          )}
        </div>

        {/* Receipt */}
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <div>
            <h2 className="text-base font-semibold text-slate-900">{t.simulator.breakdown}</h2>
            <div className="mt-4 space-y-2.5 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-600">{t.simulator.grossProceeds}</span>
                <span className="font-semibold text-slate-900 tabular-nums">
                  {formatMoney(grossILS, state.currency, fxRate)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">{t.simulator.ordinaryTax}</span>
                <span className="tabular-nums text-amber-700">
                  -{formatMoney(incomeTaxILS, state.currency, fxRate)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">{t.simulator.bituachLeumi}</span>
                <span className="tabular-nums text-slate-700">
                  -{formatMoney(blILS, state.currency, fxRate)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">{t.simulator.cgt}</span>
                <span className="tabular-nums text-indigo-700">
                  -{formatMoney(cgtILS, state.currency, fxRate)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">{t.simulator.masYesef}</span>
                <span className="tabular-nums text-red-600">
                  -{formatMoney(masYesefILS, state.currency, fxRate)}
                </span>
              </div>
              <div className="flex justify-between border-t border-slate-100 pt-2">
                <span className="text-slate-600">{t.simulator.fee}</span>
                <span className="tabular-nums text-slate-700">
                  -{formatMoney(feeILS, state.currency, fxRate, 2)}
                </span>
              </div>
            </div>
          </div>

          <div className="mt-6 rounded-xl bg-emerald-50 p-4">
            <div className="flex items-end justify-between">
              <div>
                <p className="text-xs font-semibold text-emerald-800">{t.simulator.netReceived}</p>
                <p className="mt-1 text-3xl font-bold text-emerald-700 tabular-nums">
                  {formatMoney(netILS, state.currency, fxRate)}
                </p>
                <p className="text-xs text-emerald-700/80 tabular-nums">
                  {formatSecondaryMoney(netILS, state.currency, fxRate)}
                </p>
              </div>
              <div className="text-end">
                <p className="text-xs text-emerald-800">{t.simulator.effectiveRate}</p>
                <p className="text-xl font-bold text-emerald-700 tabular-nums">
                  {formatPct(effectivePct)}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Early vs Wait comparison */}
      {earlyCompare && (
        <div className="rounded-2xl border border-indigo-200/80 bg-white p-5 shadow-xs">
          <h2 className="text-base font-semibold text-slate-900">{t.simulator.compareTitle}</h2>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4">
              <p className="text-xs font-medium text-amber-800">{t.simulator.earlyLabel}</p>
              <p className="mt-1 text-xl font-bold text-slate-900 tabular-nums">
                {formatMoney(earlyCompare.earlyNet, state.currency, fxRate)}
              </p>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
              <p className="text-xs font-medium text-emerald-800">{t.simulator.waitLabel}</p>
              <p className="mt-1 text-xl font-bold text-emerald-700 tabular-nums">
                {formatMoney(earlyCompare.waitNet, state.currency, fxRate)}
              </p>
            </div>
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-4">
              <p className="text-xs font-medium text-indigo-800">{t.simulator.savedLabel}</p>
              <p className="mt-1 text-xl font-bold text-indigo-700 tabular-nums">
                +{formatMoney(Math.max(0, earlyCompare.waitNet - earlyCompare.earlyNet), state.currency, fxRate)}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
