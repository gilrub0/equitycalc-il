import { useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  LineChart,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { PortfolioValueChart } from '../components/PortfolioValueChart';
import { TickerChartModal } from '../components/TickerChartModal';
import {
  calculateEsppFromUnits,
  calculateIncrementalBituachLeumi,
  calculateIncrementalIncomeTax,
  calculateIncrementalMasYesef,
  calculateRsuSaleTax,
  getAnnualBaseIncomeILS,
  getCurrentMonthlySalaryILS,
} from '../engine/taxEngine';
import { calculateVesting, DEFAULT_VESTING_SCHEDULE } from '../engine/vesting';
import type { AppState, TaxBreakdownResult } from '../engine/types';
import { getTranslations } from '../i18n/translations';
import {
  formatDate,
  formatILS,
  formatMoney,
  formatPct,
  formatSecondaryMoney,
  formatUSD,
} from '../utils/format';

interface OverviewPageProps {
  state: AppState;
  fxRate: number;
  onNavigate: (tab: 'rsu' | 'espp' | 'simulator' | 'settings') => void;
}

export function OverviewPage({ state, fxRate, onNavigate }: OverviewPageProps) {
  const t = getTranslations(state.language);
  const todayISO = new Date().toISOString().slice(0, 10);
  const [chartTicker, setChartTicker] = useState<{
    ticker: string;
    companyName: string;
    currentPriceUSD: number;
  } | null>(null);

  const rsuCalcs = state.rsuGrants.map((rawGrant) => {
    const v = calculateVesting(
      rawGrant.vestingStartDate || rawGrant.grantDate,
      rawGrant.totalShares,
      rawGrant.vestingSchedule ?? DEFAULT_VESTING_SCHEDULE,
      todayISO
    );
    const sellableShares = Math.max(0, v.vestedShares - (rawGrant.soldShares || 0));
    const grant = { ...rawGrant, vestedShares: sellableShares };
    const nowTax = calculateRsuSaleTax({
      grant,
      sharesToSell: sellableShares,
      salePriceUSD: grant.currentPriceUSD,
      fxRate,
      saleDateISO: todayISO,
      salary: state.salary,
      config: state.taxConfig,
    });
    const waitTax =
      grant.track === '102_capital_gains' && !nowTax.is102Qualified
        ? calculateRsuSaleTax({
            grant,
            sharesToSell: grant.vestedShares,
            salePriceUSD: grant.currentPriceUSD,
            fxRate,
            saleDateISO: todayISO,
            salary: state.salary,
            config: state.taxConfig,
            force102Qualified: true,
          })
        : nowTax;
    return { grant, nowTax, waitTax };
  });

  const esppCalcs = state.esppLots.map((lot) => {
    const res = calculateEsppFromUnits({
      unitsBought: lot.sharesPurchased,
      purchasePriceUSD: lot.purchasePriceUSD,
      purchaseDateFMVUSD: lot.purchaseDateFMVUSD,
      offeringStartFMVUSD: lot.offeringStartFMVUSD,
      salePriceUSD: lot.currentPriceUSD,
      fxAtPurchase: lot.fxAtPurchase,
      fxAtSale: fxRate,
      salary: state.salary,
      config: state.taxConfig,
    });
    return { lot, res };
  });

  const totalGrossILS =
    rsuCalcs.reduce((acc, r) => acc + r.nowTax.grossProceedsILS, 0) +
    esppCalcs.reduce((acc, e) => acc + e.res.grossSaleILS, 0);

  // Combine ordinary & capital gain portions across all holdings first so progressive
  // brackets, Bituach Leumi ceiling, and Mas Yesef match a full sell in the Simulator.
  const totalOrdinaryILS =
    rsuCalcs.reduce((acc, r) => acc + r.nowTax.ordinaryIncomeILS, 0) +
    esppCalcs.reduce(
      (acc, e) => acc + (e.lot.benefitTaxPaid ? 0 : e.res.discountBenefitILS),
      0
    );

  const totalCapitalGainILS =
    rsuCalcs.reduce((acc, r) => acc + r.nowTax.capitalGainILS, 0) +
    esppCalcs.reduce((acc, e) => acc + e.res.capitalGainILS, 0);

  const totalIncomeTaxILS = calculateIncrementalIncomeTax(
    state.salary,
    totalOrdinaryILS,
    state.taxConfig
  );
  const totalBlILS = calculateIncrementalBituachLeumi(
    getCurrentMonthlySalaryILS(state.salary),
    totalOrdinaryILS,
    state.taxConfig
  );
  const totalCgtILS = totalCapitalGainILS * state.taxConfig.capitalGainsRate;
  const totalMasYesefILS = calculateIncrementalMasYesef(
    state.salary,
    totalOrdinaryILS,
    totalCapitalGainILS,
    state.taxConfig
  );

  const totalTaxILS = totalIncomeTaxILS + totalBlILS + totalCgtILS + totalMasYesefILS;
  const totalNetILS = Math.max(0, totalGrossILS - totalTaxILS);
  const effectiveTaxPct = totalGrossILS > 0 ? (totalTaxILS / totalGrossILS) * 100 : 0;

  const eligible102GrossILS = rsuCalcs
    .filter((r) => r.nowTax.is102Qualified)
    .reduce((acc, r) => acc + r.nowTax.grossProceedsILS, 0);

  const totalWaitSavingsILS = rsuCalcs.reduce(
    (acc, r) => acc + Math.max(0, r.waitTax.netTakeHomeILS - r.nowTax.netTakeHomeILS),
    0
  );

  const chartData = [
    { name: t.overview.netLabel, value: Math.round(totalNetILS), color: '#10B981' },
    { name: t.overview.incomeTaxLabel, value: Math.round(totalIncomeTaxILS), color: '#F59E0B' },
    { name: t.overview.cgtLabel, value: Math.round(totalCgtILS), color: '#06B6D4' },
    { name: t.overview.blLabel, value: Math.round(totalBlILS), color: '#94A3B8' },
    { name: t.overview.masYesefLabel, value: Math.round(totalMasYesefILS), color: '#F43F5E' },
  ].filter((d) => d.value > 0);

  const netSharePct = totalGrossILS > 0 ? (totalNetILS / totalGrossILS) * 100 : 0;

  // Build one summary card per unique logged ticker across RSU & ESPP
  const tickerMap = new Map<
    string,
    {
      ticker: string;
      companyName: string;
      currentPriceUSD: number;
      hasRsu: boolean;
      hasEspp: boolean;
      totalShares: number;
    }
  >();
  for (const { grant } of rsuCalcs) {
    const sym = grant.ticker.trim().toUpperCase();
    if (!sym) continue;
    const existing = tickerMap.get(sym);
    if (existing) {
      existing.hasRsu = true;
      existing.totalShares += grant.vestedShares;
      if (!existing.companyName && grant.companyName) existing.companyName = grant.companyName;
      if (grant.currentPriceUSD > 0) existing.currentPriceUSD = grant.currentPriceUSD;
    } else {
      tickerMap.set(sym, {
        ticker: sym,
        companyName: grant.companyName || '',
        currentPriceUSD: grant.currentPriceUSD,
        hasRsu: true,
        hasEspp: false,
        totalShares: grant.vestedShares,
      });
    }
  }
  for (const { lot } of esppCalcs) {
    const sym = lot.ticker.trim().toUpperCase();
    if (!sym) continue;
    const existing = tickerMap.get(sym);
    if (existing) {
      existing.hasEspp = true;
      existing.totalShares += lot.sharesPurchased;
      if (existing.currentPriceUSD === 0 && lot.currentPriceUSD > 0) {
        existing.currentPriceUSD = lot.currentPriceUSD;
      }
    } else {
      tickerMap.set(sym, {
        ticker: sym,
        companyName: '',
        currentPriceUSD: lot.currentPriceUSD,
        hasRsu: false,
        hasEspp: true,
        totalShares: lot.sharesPurchased,
      });
    }
  }
  const tickerCards = Array.from(tickerMap.values());

  const renderStatusPill = (nowTax: TaxBreakdownResult, track: string) => {
    if (track !== '102_capital_gains') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
          {t.overview.ordinaryTrack}
        </span>
      );
    }
    if (nowTax.is102Qualified) {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
          <CheckCircle2 className="h-3.5 w-3.5" />
          {t.overview.eligible}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700">
        <Clock className="h-3.5 w-3.5" />
        {t.overview.lockedPrefix} ({nowTax.monthsRemainingTo102} {t.overview.monthsLeft})
      </span>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header row + salary chip */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">{t.overview.title}</h1>
          <p className="mt-1 text-sm text-slate-500">{t.overview.subtitle}</p>
        </div>
        <button
          onClick={() => onNavigate('settings')}
          className="inline-flex items-center gap-2 self-start rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-700 shadow-xs transition hover:border-indigo-300 hover:bg-indigo-50/40"
        >
          <Wallet className="h-4 w-4 text-indigo-600" />
          <span className="text-slate-500">{t.overview.salaryBanner}</span>
          <span className="font-semibold text-slate-900 tabular-nums">
            {formatILS(getAnnualBaseIncomeILS(state.salary))}
          </span>
          <span className="text-xs font-medium text-indigo-600">{t.overview.editSalary}</span>
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-md border border-slate-200/80 border-t-2 border-t-slate-400 bg-white p-4 shadow-xs dark:border-t-slate-500">
          <p className="text-[11px] font-semibold tracking-wider uppercase text-slate-500">
            {t.overview.grossValue}
          </p>
          <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
            {formatMoney(totalGrossILS, state.currency, fxRate)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {formatSecondaryMoney(totalGrossILS, state.currency, fxRate)}
          </p>
        </div>

        <div className="rounded-md border border-slate-200/80 border-t-2 border-t-emerald-500 bg-white p-4 shadow-xs">
          <p className="text-[11px] font-semibold tracking-wider uppercase text-slate-500">
            {t.overview.netTakeHome}
          </p>
          <p className="mt-2 text-2xl font-bold tracking-tight text-emerald-600 tabular-nums">
            {formatMoney(totalNetILS, state.currency, fxRate)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {formatSecondaryMoney(totalNetILS, state.currency, fxRate)}
          </p>
        </div>

        <div className="rounded-md border border-slate-200/80 border-t-2 border-t-amber-500 bg-white p-4 shadow-xs">
          <p className="text-[11px] font-semibold tracking-wider uppercase text-slate-500">
            {t.overview.taxBurden}
          </p>
          <p className="mt-2 text-2xl font-bold tracking-tight text-amber-600 tabular-nums">
            {formatPct(effectiveTaxPct)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {formatMoney(totalTaxILS, state.currency, fxRate)} · {t.overview.effectiveRate}
          </p>
        </div>

        <div className="rounded-md border border-slate-200/80 border-t-2 border-t-cyan-500 bg-white p-4 shadow-xs">
          <p className="text-[11px] font-semibold tracking-wider uppercase text-slate-500">
            {t.overview.eligible102}
          </p>
          <p className="mt-2 text-2xl font-bold tracking-tight text-teal-600 tabular-nums">
            {formatMoney(eligible102GrossILS, state.currency, fxRate)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {totalGrossILS > 0 ? formatPct((eligible102GrossILS / totalGrossILS) * 100) : '0%'}{' '}
            {t.overview.ofPortfolio}
          </p>
        </div>
      </div>

      {/* Current Stock Prices Row (one card per unique logged ticker) */}
      {tickerCards.length > 0 && (
        <section className="space-y-2.5">
          <h2 className="text-[11px] font-semibold tracking-wider uppercase text-slate-500">
            {state.language === 'he' ? 'מחירי מניות נוכחיים' : 'Current Stock Prices'}
          </h2>
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {tickerCards.map((item) => (
              <div
                key={item.ticker}
                className="flex items-center justify-between gap-3 rounded-md border border-slate-200/80 bg-white px-4 py-3.5 shadow-xs"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-bold text-slate-900">{item.ticker}</span>
                    {item.hasRsu && (
                      <span className="rounded-sm bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                        RSU
                      </span>
                    )}
                    {item.hasEspp && (
                      <span className="rounded-sm bg-teal-50 px-1.5 py-0.5 text-[10px] font-semibold text-teal-700 dark:text-cyan-400">
                        ESPP
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 truncate text-xs text-slate-500">
                    {item.companyName ? (
                      <bdi>{item.companyName}</bdi>
                    ) : (
                      `${item.totalShares} ${state.language === 'he' ? 'מניות' : 'shares'}`
                    )}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2.5">
                  <div className="text-end">
                    <p className="text-lg font-bold tracking-tight text-slate-900 tabular-nums">
                      {formatUSD(item.currentPriceUSD, 2)}
                    </p>
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      {formatILS(item.currentPriceUSD * fxRate, 2)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setChartTicker({
                        ticker: item.ticker,
                        companyName: item.companyName,
                        currentPriceUSD: item.currentPriceUSD,
                      })
                    }
                    title={state.language === 'he' ? `הצג גרף עבור ${item.ticker}` : `View ${item.ticker} chart`}
                    aria-label={state.language === 'he' ? `הצג גרף עבור ${item.ticker}` : `View ${item.ticker} chart`}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-slate-50 text-slate-500 transition hover:border-emerald-400 hover:bg-emerald-50 hover:text-emerald-600 dark:hover:text-emerald-400"
                  >
                    <LineChart className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Daily Historical Portfolio Value Chart */}
      <PortfolioValueChart state={state} fxRate={fxRate} />

      {/* Charts + Optimization Card */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs lg:col-span-2">
          <h2 className="text-base font-semibold text-slate-900">{t.overview.chartTitle}</h2>
          {chartData.length === 0 ? (
            <div className="flex h-56 items-center justify-center text-sm text-slate-400">
              {t.rsu.empty}
            </div>
          ) : (
            <div className="mt-4 flex flex-col items-center gap-6 sm:flex-row">
              <div className="relative h-56 w-56 shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={chartData}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={64}
                      outerRadius={92}
                      paddingAngle={2}
                      cornerRadius={2}
                      stroke="none"
                      isAnimationActive={true}
                    >
                      {chartData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} stroke="none" />
                      ))}
                    </Pie>
                    <Tooltip
                      wrapperStyle={{ zIndex: 50, pointerEvents: 'none' }}
                      content={({ active, payload }) => {
                        if (!active || !payload || payload.length === 0) return null;
                        const entry = payload[0].payload as {
                          name: string;
                          value: number;
                          color: string;
                        };
                        const pct = totalGrossILS > 0 ? (entry.value / totalGrossILS) * 100 : 0;
                        return (
                          <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 shadow-xl dark:border-slate-700 dark:bg-slate-900">
                            <div className="flex items-center gap-2 whitespace-nowrap text-xs font-medium text-slate-600 dark:text-slate-300">
                              <span
                                className="h-2.5 w-2.5 shrink-0 rounded-full"
                                style={{ backgroundColor: entry.color }}
                              />
                              <span>{entry.name}</span>
                            </div>
                            <div className="mt-1 flex items-baseline gap-2.5 whitespace-nowrap tabular-nums">
                              <span className="text-sm font-bold text-slate-900 dark:text-white">
                                {formatMoney(entry.value, state.currency, fxRate)}
                              </span>
                              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                                {formatPct(pct)}
                              </span>
                            </div>
                          </div>
                        );
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 z-0 flex flex-col items-center justify-center text-center">
                  <span className="text-xl font-bold text-emerald-600 tabular-nums">
                    {formatPct(netSharePct)}
                  </span>
                  <span className="text-[11px] font-medium text-slate-500">
                    {t.overview.netLabel}
                  </span>
                </div>
              </div>
              <div className="w-full space-y-1.5">
                {chartData.map((item) => {
                  const pct = totalGrossILS > 0 ? (item.value / totalGrossILS) * 100 : 0;
                  return (
                    <div
                      key={item.name}
                      className="flex items-center justify-between rounded-xl px-2.5 py-1.5 text-sm transition hover:bg-slate-50"
                    >
                      <div className="flex items-center gap-2.5">
                        <span
                          className="h-3 w-3 shrink-0 rounded-full"
                          style={{ backgroundColor: item.color }}
                        />
                        <span className="text-slate-700">{item.name}</span>
                      </div>
                      <div className="flex items-center gap-3 tabular-nums">
                        <span className="font-semibold text-slate-900">
                          {formatMoney(item.value, state.currency, fxRate)}
                        </span>
                        <span className="w-12 text-end text-xs text-slate-500">
                          {formatPct(pct)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-col justify-between rounded-2xl border border-indigo-200/80 bg-gradient-to-br from-indigo-50/70 to-white p-5 shadow-xs">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-indigo-100 px-2.5 py-1 text-xs font-semibold text-indigo-700">
              <ShieldCheck className="h-3.5 w-3.5" />
              {state.language === 'he' ? 'סעיף 102' : 'Section 102'}
            </div>
            <h2 className="mt-3 text-base font-semibold text-slate-900">
              {t.overview.optimizationTitle}
            </h2>
            {totalWaitSavingsILS > 1 ? (
              <>
                <p className="mt-1.5 text-sm text-slate-600">{t.overview.optimizationDesc}</p>
                <p className="mt-4 text-3xl font-bold text-emerald-600 tabular-nums">
                  +{formatMoney(totalWaitSavingsILS, state.currency, fxRate)}
                </p>
                <p className="mt-1 text-xs text-slate-500 tabular-nums">
                  {formatSecondaryMoney(totalWaitSavingsILS, state.currency, fxRate)}
                </p>
              </>
            ) : (
              <div className="mt-3 flex items-start gap-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{t.overview.noLockedGrants}</span>
              </div>
            )}
          </div>
          <button
            onClick={() => onNavigate('simulator')}
            className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700"
          >
            {t.nav.simulator}
            <ArrowUpRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Holdings table */}
      <div className="rounded-2xl border border-slate-200/80 bg-white shadow-xs">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="text-base font-semibold text-slate-900">{t.overview.upcomingTitle}</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-start text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-xs font-medium text-slate-500">
                <th className="px-5 py-3 text-start">{t.overview.type}</th>
                <th className="px-5 py-3 text-start">{t.overview.ticker}</th>
                <th className="px-5 py-3 text-start">{t.overview.date}</th>
                <th className="px-5 py-3 text-end">{t.overview.shares}</th>
                <th className="px-5 py-3 text-end">{t.overview.value}</th>
                <th className="px-5 py-3 text-end">{t.overview.net}</th>
                <th className="px-5 py-3 text-start">{t.overview.status}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rsuCalcs.map(({ grant, nowTax }) => (
                <tr
                  key={grant.id}
                  onClick={() => onNavigate('rsu')}
                  className="cursor-pointer transition hover:bg-slate-50"
                >
                  <td className="px-5 py-3">
                    <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-700">
                      RSU
                    </span>
                  </td>
                  <td className="px-5 py-3 font-semibold text-slate-900">{grant.ticker}</td>
                  <td className="px-5 py-3 text-slate-600">
                    {formatDate(grant.grantDate, state.language)}
                  </td>
                  <td className="px-5 py-3 text-end tabular-nums text-slate-700">
                    {grant.vestedShares}
                  </td>
                  <td className="px-5 py-3 text-end tabular-nums text-slate-900">
                    {formatMoney(nowTax.grossProceedsILS, state.currency, fxRate)}
                  </td>
                  <td className="px-5 py-3 text-end font-semibold tabular-nums text-emerald-600">
                    {formatMoney(nowTax.netTakeHomeILS, state.currency, fxRate)}
                  </td>
                  <td className="px-5 py-3">{renderStatusPill(nowTax, grant.track)}</td>
                </tr>
              ))}
              {esppCalcs.map(({ lot, res }) => (
                <tr
                  key={lot.id}
                  onClick={() => onNavigate('espp')}
                  className="cursor-pointer transition hover:bg-slate-50"
                >
                  <td className="px-5 py-3">
                    <span className="rounded-md bg-teal-50 px-2 py-0.5 text-xs font-semibold text-teal-700">
                      ESPP
                    </span>
                  </td>
                  <td className="px-5 py-3 font-semibold text-slate-900">{lot.ticker}</td>
                  <td className="px-5 py-3 text-slate-600">
                    {formatDate(lot.purchaseDate, state.language)}
                  </td>
                  <td className="px-5 py-3 text-end tabular-nums text-slate-700">
                    {lot.sharesPurchased}
                  </td>
                  <td className="px-5 py-3 text-end tabular-nums text-slate-900">
                    {formatMoney(res.grossSaleILS, state.currency, fxRate)}
                  </td>
                  <td className="px-5 py-3 text-end font-semibold tabular-nums text-emerald-600">
                    {formatMoney(res.netProceedsILS, state.currency, fxRate)}
                  </td>
                  <td className="px-5 py-3">
                    <span className="inline-flex items-center rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-medium text-teal-700">
                      {t.overview.esppLot}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <TickerChartModal
        open={chartTicker !== null}
        ticker={chartTicker?.ticker ?? ''}
        companyName={chartTicker?.companyName}
        currentPriceUSD={chartTicker?.currentPriceUSD ?? 0}
        fxRate={fxRate}
        language={state.language}
        stockProxyUrl={state.stockProxyUrl}
        onClose={() => setChartTicker(null)}
      />
    </div>
  );
}
