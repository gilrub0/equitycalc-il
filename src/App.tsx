import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Briefcase,
  Calculator,
  HardDrive,
  Languages,
  LayoutDashboard,
  Monitor,
  Moon,
  RefreshCw,
  SlidersHorizontal,
  Sun,
  TrendingUp,
} from 'lucide-react';
import { getActiveFxRate } from './engine/taxEngine';
import type {
  AppState,
  EsppLot,
  FxState,
  RsuGrant,
  SalaryProfile,
  ThemeMode,
} from './engine/types';
import { getTranslations } from './i18n/translations';
import { BackupPage } from './pages/BackupPage';
import { EsppPage } from './pages/EsppPage';
import { OverviewPage } from './pages/OverviewPage';
import { RsuPage } from './pages/RsuPage';
import { SettingsPage } from './pages/SettingsPage';
import { SimulatorPage } from './pages/SimulatorPage';
import { fetchLiveUsdIlsRate, lookupTickerQuote } from './services/stockService';
import { loadAppState, saveAppState } from './storage/localStore';

type Tab = 'overview' | 'rsu' | 'espp' | 'simulator' | 'settings' | 'backup';

export function App() {
  const [state, setState] = useState<AppState>(() => loadAppState());
  const [activeTab, setActiveTab] = useState<Tab>('overview');
  const t = getTranslations(state.language);
  const theme: ThemeMode = state.theme ?? 'system';

  const activeFxRate = getActiveFxRate(
    state.fx.overrideEnabled,
    state.fx.overrideRate,
    state.fx.liveRate
  );

  // Apply RTL/LTR and lang attribute to <html>
  useEffect(() => {
    document.documentElement.dir = state.language === 'he' ? 'rtl' : 'ltr';
    document.documentElement.lang = state.language;
  }, [state.language]);

  // Apply Light / Dark / System theme to <html> and react to OS preference changes
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const shouldBeDark = theme === 'dark' || (theme === 'system' && media.matches);
      document.documentElement.classList.toggle('dark', shouldBeDark);
    };
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [theme]);

  // Persist to localStorage automatically
  useEffect(() => {
    const timer = setTimeout(() => {
      saveAppState(state);
    }, 150);
    return () => clearTimeout(timer);
  }, [state]);

  const refreshLiveFx = useCallback(async () => {
    setState((prev) => ({
      ...prev,
      fx: { ...prev.fx, fetchStatus: 'loading' },
    }));
    const rate = await fetchLiveUsdIlsRate();
    setState((prev) => ({
      ...prev,
      fx: {
        ...prev.fx,
        liveRate: rate ?? prev.fx.liveRate,
        lastFetchedISO: rate ? new Date().toISOString() : prev.fx.lastFetchedISO,
        fetchStatus: rate ? 'ok' : 'error',
      },
    }));
  }, []);

  const stateRef = useRef(state);
  stateRef.current = state;
  const [stockPricesLoading, setStockPricesLoading] = useState(false);

  const refreshLiveStockPrices = useCallback(async () => {
    const snapshot = stateRef.current;
    const tickerSet = new Set<string>();
    for (const g of snapshot.rsuGrants) {
      if (g.companyType === 'public' && g.ticker.trim()) {
        tickerSet.add(g.ticker.trim().toUpperCase());
      }
    }
    for (const l of snapshot.esppLots) {
      if (l.ticker.trim()) {
        tickerSet.add(l.ticker.trim().toUpperCase());
      }
    }
    const tickers = Array.from(tickerSet);
    if (tickers.length === 0) return;

    setStockPricesLoading(true);
    try {
      const results = await Promise.all(tickers.map((sym) => lookupTickerQuote(sym)));
      const priceMap = new Map<string, { price: number; companyName: string | null }>();
      for (const q of results) {
        if (q.currentPriceUSD !== null && q.currentPriceUSD > 0) {
          priceMap.set(q.ticker.toUpperCase(), {
            price: q.currentPriceUSD,
            companyName: q.companyName,
          });
        }
      }
      if (priceMap.size === 0) return;

      setState((prev) => {
        let changed = false;
        const rsuGrants = prev.rsuGrants.map((g) => {
          const hit = priceMap.get(g.ticker.trim().toUpperCase());
          if (!hit) return g;
          const nextCompany = g.companyName || hit.companyName || g.companyName;
          if (g.currentPriceUSD === hit.price && g.companyName === nextCompany) return g;
          changed = true;
          return { ...g, currentPriceUSD: hit.price, companyName: nextCompany };
        });
        const esppLots = prev.esppLots.map((l) => {
          const hit = priceMap.get(l.ticker.trim().toUpperCase());
          if (!hit || l.currentPriceUSD === hit.price) return l;
          changed = true;
          return { ...l, currentPriceUSD: hit.price };
        });
        return changed ? { ...prev, rsuGrants, esppLots } : prev;
      });
    } finally {
      setStockPricesLoading(false);
    }
  }, []);

  // Fetch live USD/ILS rate and live stock prices on mount, every 5 minutes while visible,
  // and whenever the user returns to the app after more than 60 seconds.
  useEffect(() => {
    const INTERVAL_MS = 5 * 60 * 1000;
    const VISIBILITY_COOLDOWN_MS = 60 * 1000;
    let lastRefreshAt = Date.now();

    const runRefresh = () => {
      lastRefreshAt = Date.now();
      void refreshLiveFx();
      void refreshLiveStockPrices();
    };

    runRefresh();

    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        runRefresh();
      }
    }, INTERVAL_MS);

    const handleVisibilityChange = () => {
      if (
        document.visibilityState === 'visible' &&
        Date.now() - lastRefreshAt >= VISIBILITY_COOLDOWN_MS
      ) {
        runRefresh();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [refreshLiveFx, refreshLiveStockPrices]);

  const isHe = state.language === 'he';
  const navItems: Array<{
    id: Tab;
    label: string;
    mobileLabel: string;
    icon: typeof LayoutDashboard;
  }> = [
    {
      id: 'overview',
      label: t.nav.overview,
      mobileLabel: isHe ? 'סקירה' : 'Overview',
      icon: LayoutDashboard,
    },
    {
      id: 'rsu',
      label: t.nav.rsu,
      mobileLabel: 'RSU',
      icon: TrendingUp,
    },
    {
      id: 'espp',
      label: t.nav.espp,
      mobileLabel: 'ESPP',
      icon: Briefcase,
    },
    {
      id: 'simulator',
      label: t.nav.simulator,
      mobileLabel: isHe ? 'מכירה' : 'Sell',
      icon: Calculator,
    },
    {
      id: 'settings',
      label: t.nav.settings,
      mobileLabel: isHe ? 'שכר ומס' : 'Tax',
      icon: SlidersHorizontal,
    },
    {
      id: 'backup',
      label: t.nav.backup,
      mobileLabel: isHe ? 'גיבוי' : 'Backup',
      icon: HardDrive,
    },
  ];

  const handleAddGrant = (grant: RsuGrant) =>
    setState((prev) => ({ ...prev, rsuGrants: [grant, ...prev.rsuGrants] }));

  const handleUpdateGrant = (grant: RsuGrant) =>
    setState((prev) => ({
      ...prev,
      rsuGrants: prev.rsuGrants.map((g) => (g.id === grant.id ? grant : g)),
    }));

  const handleDeleteGrant = (id: string) =>
    setState((prev) => ({
      ...prev,
      rsuGrants: prev.rsuGrants.filter((g) => g.id !== id),
    }));

  const handleAddLot = (lot: EsppLot) =>
    setState((prev) => ({ ...prev, esppLots: [lot, ...prev.esppLots] }));

  const handleUpdateLot = (lot: EsppLot) =>
    setState((prev) => ({
      ...prev,
      esppLots: prev.esppLots.map((l) => (l.id === lot.id ? lot : l)),
    }));

  const handleDeleteLot = (id: string) =>
    setState((prev) => ({
      ...prev,
      esppLots: prev.esppLots.filter((l) => l.id !== id),
    }));

  const handleUpdateSalary = (salary: SalaryProfile) =>
    setState((prev) => ({ ...prev, salary }));

  const handleUpdateFx = (fxPatch: Partial<FxState>) =>
    setState((prev) => ({ ...prev, fx: { ...prev.fx, ...fxPatch } }));

  const themeOptions: Array<{ id: ThemeMode; icon: typeof Sun; title: string }> = [
    { id: 'system', icon: Monitor, title: state.language === 'he' ? 'מערכת' : 'System' },
    { id: 'light', icon: Sun, title: state.language === 'he' ? 'בהיר' : 'Light' },
    { id: 'dark', icon: Moon, title: state.language === 'he' ? 'כהה' : 'Dark' },
  ];

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="hidden w-60 shrink-0 border-e border-slate-200 bg-white lg:flex lg:flex-col">
        <div className="flex h-14 items-center gap-3 border-b border-slate-200 px-4">
          <img
            src={`${import.meta.env.BASE_URL}icon.svg`}
            alt="EquityCalc IL"
            className="h-8 w-8 rounded-md shadow-xs"
          />
          <div className="min-w-0">
            <p className="truncate text-sm font-bold tracking-wide uppercase text-slate-900">
              {t.appName}
            </p>
            <p className="truncate text-[11px] text-slate-500">{t.appSubtitle}</p>
          </div>
        </div>

        <nav className="flex-1 space-y-0.5 p-2">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`flex w-full items-center gap-3 rounded-md border-s-2 px-3 py-2 text-sm font-medium transition ${
                  active
                    ? 'border-emerald-500 bg-emerald-50 text-emerald-700 dark:border-emerald-400 dark:text-emerald-400'
                    : 'border-transparent text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Icon
                  className={`h-4 w-4 ${active ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}`}
                />
                {item.label}
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 py-2.5 backdrop-blur-sm sm:px-6 lg:h-14 lg:flex-nowrap lg:py-0">
          <div className="flex items-center gap-2.5 lg:hidden">
            <img
              src={`${import.meta.env.BASE_URL}icon.svg`}
              alt="EquityCalc IL"
              className="h-7 w-7 rounded-md"
            />
            <span className="text-sm font-bold tracking-wide uppercase text-slate-900">
              {t.appName}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:ms-auto">
            {/* FX Rate Status Strip */}
            <button
              onClick={() => void refreshLiveFx()}
              title={t.header.refreshRate}
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold tabular-nums transition ${
                state.fx.overrideEnabled
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-500/40 dark:text-emerald-400'
                  : state.fx.fetchStatus === 'error'
                  ? 'border-amber-200 bg-amber-50 text-amber-800 dark:text-amber-300'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <RefreshCw
                className={`h-3 w-3 ${state.fx.fetchStatus === 'loading' ? 'animate-spin' : ''}`}
              />
              <span>USD/ILS {activeFxRate.toFixed(3)}</span>
              {state.fx.overrideEnabled ? (
                <span className="hidden sm:inline">· {t.header.overrideActive}</span>
              ) : state.fx.fetchStatus === 'error' ? (
                <span className="hidden sm:inline">· {t.header.rateUnavailable}</span>
              ) : state.fx.liveRate ? (
                <span className="hidden items-center gap-1 text-emerald-600 dark:text-emerald-400 sm:inline-flex">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  {t.header.liveRate}
                </span>
              ) : null}
            </button>

            {/* Theme Switcher (System / Light / Dark) */}
            <div
              className="inline-flex rounded-md border border-slate-200 bg-slate-100 p-0.5"
              role="group"
              aria-label="Theme"
            >
              {themeOptions.map((opt) => {
                const Icon = opt.icon;
                const active = theme === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    title={opt.title}
                    onClick={() => setState((prev) => ({ ...prev, theme: opt.id }))}
                    className={`rounded-sm p-1.5 transition ${
                      active
                        ? 'bg-white text-emerald-600 shadow-xs dark:text-emerald-400'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                  </button>
                );
              })}
            </div>

            {/* Currency Toggle */}
            <div className="inline-flex rounded-md border border-slate-200 bg-slate-100 p-0.5 text-xs font-semibold">
              {(['ILS', 'USD'] as const).map((cur) => (
                <button
                  key={cur}
                  onClick={() => setState((prev) => ({ ...prev, currency: cur }))}
                  className={`rounded-sm px-2.5 py-1 transition ${
                    state.currency === cur
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {cur === 'ILS' ? '₪ ILS' : '$ USD'}
                </button>
              ))}
            </div>

            {/* Language Toggle */}
            <button
              onClick={() =>
                setState((prev) => ({
                  ...prev,
                  language: prev.language === 'en' ? 'he' : 'en',
                }))
              }
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              <Languages className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              {state.language === 'en' ? 'עברית' : 'EN'}
            </button>
          </div>
        </header>

        {/* Page Content */}
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 pb-24 sm:px-6 lg:pb-8">
          {activeTab === 'overview' && (
            <OverviewPage
              state={state}
              fxRate={activeFxRate}
              onNavigate={setActiveTab}
              onRefreshPrices={() => void refreshLiveStockPrices()}
              isRefreshingPrices={stockPricesLoading}
            />
          )}
          {activeTab === 'rsu' && (
            <RsuPage
              state={state}
              fxRate={activeFxRate}
              onAddGrant={handleAddGrant}
              onUpdateGrant={handleUpdateGrant}
              onDeleteGrant={handleDeleteGrant}
            />
          )}
          {activeTab === 'espp' && (
            <EsppPage
              state={state}
              fxRate={activeFxRate}
              onAddLot={handleAddLot}
              onUpdateLot={handleUpdateLot}
              onDeleteLot={handleDeleteLot}
            />
          )}
          {activeTab === 'simulator' && <SimulatorPage state={state} fxRate={activeFxRate} />}
          {activeTab === 'settings' && (
            <SettingsPage
              state={state}
              activeFxRate={activeFxRate}
              onUpdateSalary={handleUpdateSalary}
              onUpdateFx={handleUpdateFx}
              onRefreshFx={() => void refreshLiveFx()}
            />
          )}
          {activeTab === 'backup' && (
            <BackupPage
              state={state}
              onReplaceState={(next) => setState(next)}
              onRefreshFx={() => void refreshLiveFx()}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation (Android/Phone Friendly) */}
      <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-6 border-t border-slate-200 bg-white/95 px-0.5 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur-sm lg:hidden">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id)}
              className={`flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl py-1 text-[10px] font-medium transition sm:text-[11px] ${
                active ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-500'
              }`}
            >
              <span
                className={`flex h-7 w-10 items-center justify-center rounded-full transition ${
                  active ? 'bg-indigo-50 dark:bg-indigo-500/20' : ''
                }`}
              >
                <Icon className="h-[18px] w-[18px]" />
              </span>
              <span className="whitespace-nowrap leading-tight">{item.mobileLabel}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}

export default App;
