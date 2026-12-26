import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Info, Loader2, Pencil, RefreshCw, Save, Trash2, X } from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { calculateEsppFromUnits } from '../engine/taxEngine';
import type { AppState, EsppLot } from '../engine/types';
import { lookupTickerQuote } from '../services/stockService';
import { formatDate, formatILS, formatMoney, formatPct, formatUSD } from '../utils/format';

interface EsppPageProps {
  state: AppState;
  fxRate: number;
  onAddLot: (lot: EsppLot) => void;
  onUpdateLot: (lot: EsppLot) => void;
  onDeleteLot: (id: string) => void;
}

function LabelWithInfo({ label, tooltip }: { label: string; tooltip: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
      <span>{label}</span>
      <span className="group relative inline-flex cursor-help items-center">
        <Info className="h-3.5 w-3.5 text-slate-400 transition group-hover:text-teal-600" />
        <span className="pointer-events-none invisible absolute bottom-full start-1/2 z-30 mb-1.5 w-56 -translate-x-1/2 rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] font-normal leading-snug text-white opacity-0 shadow-lg transition group-hover:visible group-hover:opacity-100 rtl:translate-x-1/2">
          {tooltip}
        </span>
      </span>
    </span>
  );
}

export function EsppPage({ state, fxRate, onAddLot, onUpdateLot, onDeleteLot }: EsppPageProps) {
  const isHe = state.language === 'he';
  const todayISO = new Date().toISOString().slice(0, 10);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [pendingDeleteLot, setPendingDeleteLot] = useState<EsppLot | null>(null);
  const [taxModalLot, setTaxModalLot] = useState<EsppLot | null>(null);
  const [ticker, setTicker] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(todayISO);
  const [unitsBought, setUnitsBought] = useState(0);
  const [purchasePriceUSD, setPurchasePriceUSD] = useState(0);
  const [purchaseDateFMVUSD, setPurchaseDateFMVUSD] = useState(0);
  const [salePriceUSD, setSalePriceUSD] = useState(0);
  const [benefitTaxPaid, setBenefitTaxPaid] = useState(false);
  const [fetchingPrice, setFetchingPrice] = useState(false);

  const handleFetchCurrentPrice = async (symOverride?: string) => {
    const sym = (symOverride ?? ticker).trim().toUpperCase();
    if (!sym) return;

    const knownGrant = state.rsuGrants.find(
      (g) => g.ticker.toUpperCase() === sym && g.currentPriceUSD > 0
    );
    if (knownGrant && salePriceUSD === 0) {
      setSalePriceUSD(knownGrant.currentPriceUSD);
    }

    setFetchingPrice(true);
    const quote = await lookupTickerQuote(sym, state.stockProxyUrl);
    if (quote.currentPriceUSD !== null) {
      setSalePriceUSD(quote.currentPriceUSD);
    }
    setFetchingPrice(false);
  };

  const handleEditLot = (lot: EsppLot) => {
    setEditingId(lot.id);
    setTicker(lot.ticker);
    setPurchaseDate(lot.purchaseDate || todayISO);
    setUnitsBought(lot.sharesPurchased);
    setPurchasePriceUSD(lot.purchasePriceUSD);
    setPurchaseDateFMVUSD(lot.purchaseDateFMVUSD);
    setSalePriceUSD(lot.currentPriceUSD);
    setBenefitTaxPaid(Boolean(lot.benefitTaxPaid));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setTicker('');
    setPurchaseDate(todayISO);
    setUnitsBought(0);
    setPurchasePriceUSD(0);
    setPurchaseDateFMVUSD(0);
    setSalePriceUSD(0);
    setBenefitTaxPaid(false);
  };

  const labels = isHe
    ? {
        title: 'תוכנית ESPP וסימולטור',
        subtitle: 'מעקב לפי כמות מניות ומחיר רכישה · ההטבה הפירותית מחושבת מול מחיר השוק ברכישה',
        formTitle: editingId ? 'עריכת מנת ESPP' : 'פרטי רכישה',
        save: editingId ? 'עדכן' : 'שמור',
        cancel: 'ביטול',
        ticker: 'טיקר',
        tickerInfo: 'סימול המניה בבורסה (לדוגמה: GOOGL, AAPL, MSFT).',
        purchaseDate: 'תאריך רכישה',
        purchaseDateInfo: 'התאריך שבו נרכשו המניות עבורך בתוכנית ה-ESPP. ניתן לערוך בכל עת.',
        units: 'כמות מניות שנרכשו',
        unitsInfo: 'מספר המניות השלמות שנרכשו עבורך בפועל בתאריך הרכישה.',
        paidPrice: 'מחיר רכישה למניה ($)',
        paidPriceInfo: 'המחיר בפועל ששילמת למניה (אחרי הנחת ה-ESPP).',
        purchaseFMV: 'מחיר שוק ברכישה ($)',
        purchaseFMVInfo: 'שווי השוק ההוגן (FMV) של המניה ביום שבו בוצעה הרכישה. משמש כבסיס לחישוב מס ההטבה הפירותית.',
        salePrice: 'מחיר מכירה משוער ($)',
        salePriceInfo: 'המחיר שבו תרצה להדמות מכירה (נוכחי או עתידי).',
        benefitPaidLabel: 'מס על ההטבה כבר נוכה מהשכר',
        benefitPaidInfo:
          'סמן אם המעסיק כבר ניכה מתלוש השכר את מס ההכנסה וביטוח לאומי על הטבת ה-ESPP — כך שבמכירה ינוכה רק מס רווח הון (25%).',
        resultTitle: 'פירוט מיסוי ישראלי',
        totalPaid: 'סה״כ ששולם',
        benefitBase: 'בסיס חישוב הטבה',
        unitsLabel: 'יחידות',
        valueCol: 'שווי נוכחי',
        discountOrdinary: 'הטבת עובד (מס שכר)',
        postPurchaseGain: 'רווח הון (25%)',
        capitalLoss: 'הפסד הון (0 מס)',
        incomeTax: 'מס הכנסה פירותי',
        blTax: 'ביטוח לאומי ובריאות',
        cgtTax: 'מס רווח הון (25%)',
        masYesef: 'מס יסף',
        alreadyPaid: 'שולם בתלוש (הטבה)',
        dueAtSale: 'ינוכה במכירה',
        estimatedTaxes: 'סה״כ מס',
        netProfit: 'רווח נטו',
        roi: 'תשואה (ROI)',
        quickSale: 'מכירה במחיר רכישה (שוק)',
        holdMore: 'החזקה (+10% צמיחה)',
        savedLots: 'מנות ESPP שמורות',
        noLots: 'אין עדיין מנות ESPP שמורות. הזן פרטים למעלה ולחץ על שמור.',
        date: 'תאריך',
        actions: 'פעולות',
        edit: 'ערוך',
        delete: 'מחק',
        basePurchase: 'לפי מחיר רכישה',
        paidBadge: 'נוכה בשכר',
      }
    : {
        title: 'ESPP Plans & Calculator',
        subtitle: 'Track actual units bought & price paid · Employee benefit taxed against Purchase Date FMV',
        formTitle: editingId ? 'Edit ESPP Lot' : 'Purchase Details',
        save: editingId ? 'Update' : 'Save',
        cancel: 'Cancel',
        ticker: 'Ticker',
        tickerInfo: 'Stock ticker symbol (e.g., GOOGL, AAPL, MSFT).',
        purchaseDate: 'Purchase Date',
        purchaseDateInfo: 'The date the ESPP shares were purchased for you. You can edit it anytime.',
        units: 'Units Bought (whole)',
        unitsInfo: 'Number of whole shares actually purchased for you on the purchase date.',
        paidPrice: 'Purchase Price / Share ($)',
        paidPriceInfo: 'The actual discounted price per share you paid.',
        purchaseFMV: 'Purchase Date FMV ($)',
        purchaseFMVInfo: 'Fair market value (closing price) of the stock on the purchase date. Used as the base for employee benefit tax.',
        salePrice: 'Simulated Sale Price ($)',
        salePriceInfo: 'Target or current market price per share to simulate selling at.',
        benefitPaidLabel: 'Benefit tax already deducted from salary',
        benefitPaidInfo:
          'Check if your employer already withheld income tax & Bituach Leumi on the ESPP discount via payroll — so only capital gains tax (25%) remains to be deducted at sale.',
        resultTitle: 'Israeli Tax Breakdown',
        totalPaid: 'Total Paid',
        benefitBase: 'Benefit Tax Base',
        unitsLabel: 'Units',
        valueCol: 'Value',
        discountOrdinary: 'Employee Benefit (Salary Tax)',
        postPurchaseGain: 'Capital Gain (25%)',
        capitalLoss: 'Capital Loss (0 CGT)',
        incomeTax: 'Ordinary Income Tax',
        blTax: 'Bituach Leumi & Health',
        cgtTax: 'Capital Gains Tax (25%)',
        masYesef: 'Mas Yesef (Surtax)',
        alreadyPaid: 'Already Paid (Salary)',
        dueAtSale: 'To Be Deducted at Sale',
        estimatedTaxes: 'Est. Tax',
        netProfit: 'Net Profit',
        roi: 'ROI',
        quickSale: 'Sell at Purchase FMV',
        holdMore: 'Hold (+10% Growth)',
        savedLots: 'Saved ESPP Lots',
        noLots: 'No saved ESPP lots yet. Enter your purchase details above and click Save.',
        date: 'Date',
        actions: 'Actions',
        edit: 'Edit',
        delete: 'Delete',
        basePurchase: 'Purchase Date FMV',
        paidBadge: 'Paid in salary',
      };

  const effectiveSalePrice = salePriceUSD > 0 ? salePriceUSD : purchaseDateFMVUSD;

  const sim = calculateEsppFromUnits({
    unitsBought,
    purchasePriceUSD,
    purchaseDateFMVUSD,
    salePriceUSD: effectiveSalePrice,
    fxAtPurchase: fxRate,
    fxAtSale: fxRate,
    salary: state.salary,
    config: state.taxConfig,
  });

  const benefitTaxPartILS = sim.incomeTaxOnDiscountILS + sim.bituachLeumiILS;
  const alreadyPaidTaxILS = benefitTaxPaid ? benefitTaxPartILS : 0;
  const dueAtSaleTaxILS = Math.max(0, sim.totalTaxILS - alreadyPaidTaxILS);

  const quickSale = calculateEsppFromUnits({
    unitsBought,
    purchasePriceUSD,
    purchaseDateFMVUSD,
    salePriceUSD: purchaseDateFMVUSD,
    fxAtPurchase: fxRate,
    fxAtSale: fxRate,
    salary: state.salary,
    config: state.taxConfig,
  });

  const holdGrowth = calculateEsppFromUnits({
    unitsBought,
    purchasePriceUSD,
    purchaseDateFMVUSD,
    salePriceUSD: purchaseDateFMVUSD * 1.1,
    fxAtPurchase: fxRate,
    fxAtSale: fxRate,
    salary: state.salary,
    config: state.taxConfig,
  });

  const handleSaveLot = () => {
    const cleanDate = purchaseDate || todayISO;
    const wholeUnits = Math.max(0, Math.floor(unitsBought));
    const lot: EsppLot = {
      id: editingId ?? `espp-${Date.now()}`,
      ticker: ticker.trim().toUpperCase() || 'ESPP',
      offeringStartDate: cleanDate,
      purchaseDate: cleanDate,
      offeringMonths: 0,
      monthlySalarySnapshotILS: state.salary.monthlyGrossSalaryILS,
      contributionPct: 0,
      discountRate: 0,
      hasLookback: false,
      offeringStartFMVUSD: 0,
      purchaseDateFMVUSD: Math.max(0, purchaseDateFMVUSD),
      currentPriceUSD: Math.max(0, effectiveSalePrice),
      fxAtPurchase: fxRate,
      sharesPurchased: wholeUnits,
      purchasePriceUSD: Math.max(0, purchasePriceUSD),
      actualCostILS: sim.actualCostILS,
      refundILS: 0,
      benefitTaxPaid,
    };
    if (editingId) {
      onUpdateLot(lot);
    } else {
      onAddLot(lot);
    }
    handleCancelEdit();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">{labels.title}</h1>
        <p className="mt-1 text-sm text-slate-500">{labels.subtitle}</p>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Inputs Card */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-900">{labels.formTitle}</h2>
            <div className="flex items-center gap-2">
              {editingId && (
                <button
                  type="button"
                  onClick={handleCancelEdit}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 transition hover:bg-slate-50"
                >
                  <X className="h-3.5 w-3.5" />
                  {labels.cancel}
                </button>
              )}
              <button
                onClick={handleSaveLot}
                disabled={unitsBought <= 0 || purchasePriceUSD <= 0}
                className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-teal-700 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                {labels.save}
              </button>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="block text-sm">
              <LabelWithInfo label={labels.ticker} tooltip={labels.tickerInfo} />
              <input
                type="text"
                value={ticker}
                onChange={(e) => setTicker(e.target.value.toUpperCase())}
                onBlur={() => void handleFetchCurrentPrice()}
                placeholder="GOOGL"
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm uppercase focus:border-teal-500 focus:outline-none"
              />
            </label>

            <label className="block text-sm">
              <LabelWithInfo label={labels.purchaseDate} tooltip={labels.purchaseDateInfo} />
              <input
                type="date"
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
              />
            </label>

            <label className="block text-sm">
              <LabelWithInfo label={labels.units} tooltip={labels.unitsInfo} />
              <input
                type="number"
                min={0}
                step={1}
                value={unitsBought}
                onChange={(e) => setUnitsBought(Math.max(0, Math.floor(Number(e.target.value) || 0)))}
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-teal-500 focus:outline-none"
              />
            </label>

            <label className="block text-sm">
              <LabelWithInfo label={labels.paidPrice} tooltip={labels.paidPriceInfo} />
              <input
                type="number"
                min={0}
                step="0.01"
                value={purchasePriceUSD}
                onChange={(e) => setPurchasePriceUSD(Math.max(0, Number(e.target.value) || 0))}
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-teal-500 focus:outline-none"
              />
            </label>

            <label className="block text-sm">
              <LabelWithInfo label={labels.purchaseFMV} tooltip={labels.purchaseFMVInfo} />
              <input
                type="number"
                min={0}
                step="0.01"
                value={purchaseDateFMVUSD}
                onChange={(e) => setPurchaseDateFMVUSD(Math.max(0, Number(e.target.value) || 0))}
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-teal-500 focus:outline-none"
              />
            </label>

            <div className="block text-sm">
              <LabelWithInfo label={labels.salePrice} tooltip={labels.salePriceInfo} />
              <div className="mt-1.5 flex gap-2">
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={salePriceUSD}
                  onChange={(e) => setSalePriceUSD(Math.max(0, Number(e.target.value) || 0))}
                  placeholder={purchaseDateFMVUSD > 0 ? String(purchaseDateFMVUSD) : '0.00'}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-teal-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => void handleFetchCurrentPrice()}
                  disabled={!ticker.trim() || fetchingPrice}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
                >
                  {fetchingPrice ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  {isHe ? 'מחיר נוכחי' : 'Current'}
                </button>
              </div>
            </div>

            {/* Benefit Tax Already Deducted From Salary */}
            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-sm sm:col-span-2">
              <LabelWithInfo label={labels.benefitPaidLabel} tooltip={labels.benefitPaidInfo} />
              <input
                type="checkbox"
                checked={benefitTaxPaid}
                onChange={(e) => setBenefitTaxPaid(e.target.checked)}
                className="h-4 w-4 shrink-0 rounded accent-teal-600"
              />
            </label>
          </div>
        </div>

        {/* Receipt Breakdown Card */}
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <div>
            <h2 className="text-base font-semibold text-slate-900">{labels.resultTitle}</h2>
            <div className="mt-4 grid grid-cols-2 gap-4 text-sm sm:grid-cols-3">
              <div>
                <p className="text-xs text-slate-500">{labels.totalPaid}</p>
                <p className="mt-0.5 font-semibold text-slate-900 tabular-nums">
                  {formatMoney(sim.actualCostILS, state.currency, fxRate)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">{labels.unitsLabel}</p>
                <p className="mt-0.5 font-bold text-teal-600 tabular-nums">{sim.sharesPurchased}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">{labels.benefitBase}</p>
                <p className="mt-0.5 font-semibold text-slate-900 tabular-nums">
                  {formatUSD(sim.basePriceUSD, 2)}
                </p>
                <p className="text-[11px] text-slate-500">{labels.basePurchase}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">{labels.discountOrdinary}</p>
                <p className="mt-0.5 font-semibold text-amber-600 tabular-nums">
                  {formatMoney(sim.discountBenefitILS, state.currency, fxRate)}
                </p>
              </div>
              <div className="sm:col-span-2">
                <p className="text-xs text-slate-500">
                  {sim.capitalLossILS > 0 ? labels.capitalLoss : labels.postPurchaseGain}
                </p>
                <p className="mt-0.5 font-semibold text-indigo-600 tabular-nums">
                  {sim.capitalLossILS > 0
                    ? `-${formatMoney(sim.capitalLossILS, state.currency, fxRate)}`
                    : formatMoney(sim.capitalGainILS, state.currency, fxRate)}
                </p>
              </div>
            </div>

            <div className="mt-5 space-y-2 rounded-xl bg-slate-50 p-4 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-600">{labels.incomeTax}</span>
                <span className="font-medium tabular-nums">
                  {formatMoney(sim.incomeTaxOnDiscountILS, state.currency, fxRate)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">{labels.blTax}</span>
                <span className="font-medium tabular-nums">
                  {formatMoney(sim.bituachLeumiILS, state.currency, fxRate)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">{labels.cgtTax}</span>
                <span className="font-medium tabular-nums">
                  {formatMoney(sim.capitalGainsTaxILS, state.currency, fxRate)}
                </span>
              </div>
              {sim.masYesefILS > 0 && (
                <div className="flex justify-between">
                  <span className="text-slate-600">{labels.masYesef}</span>
                  <span className="font-medium tabular-nums text-red-600">
                    {formatMoney(sim.masYesefILS, state.currency, fxRate)}
                  </span>
                </div>
              )}

              {benefitTaxPaid && (
                <>
                  <div className="my-1.5 border-t border-slate-200" />
                  <div className="flex justify-between text-emerald-700">
                    <span>{labels.alreadyPaid}</span>
                    <span className="font-semibold tabular-nums">
                      {formatMoney(alreadyPaidTaxILS, state.currency, fxRate)}
                    </span>
                  </div>
                  <div className="flex justify-between font-semibold text-amber-600">
                    <span>{labels.dueAtSale}</span>
                    <span className="tabular-nums">
                      {formatMoney(dueAtSaleTaxILS, state.currency, fxRate)}
                    </span>
                  </div>
                </>
              )}

              <div className="flex justify-between border-t border-slate-200 pt-2 font-semibold">
                <span className="text-slate-800">{labels.estimatedTaxes}</span>
                <span className="tabular-nums text-amber-600">
                  {formatMoney(sim.totalTaxILS, state.currency, fxRate)}
                </span>
              </div>
            </div>
          </div>

          <div className="mt-5 flex items-end justify-between border-t border-slate-100 pt-4">
            <div>
              <p className="text-xs font-medium text-slate-500">{labels.netProfit}</p>
              <p
                className={`text-3xl font-bold tabular-nums ${
                  sim.netProfitILS >= 0 ? 'text-emerald-600' : 'text-red-600'
                }`}
              >
                {formatMoney(sim.netProfitILS, state.currency, fxRate)}
              </p>
            </div>
            <div className="text-end">
              <p className="text-xs font-medium text-slate-500">{labels.roi}</p>
              <p className="text-2xl font-bold text-teal-600 tabular-nums">
                {formatPct(sim.roiPct)}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Quick Sale vs Hold comparison */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-teal-600">
            {labels.quickSale}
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
          <p className="text-xs font-semibold uppercase tracking-wide text-indigo-600">
            {labels.holdMore}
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
          <h2 className="text-base font-semibold text-slate-900">{labels.savedLots}</h2>
        </div>
        {state.esppLots.length === 0 ? (
          <p className="p-6 text-center text-sm text-slate-500">{labels.noLots}</p>
        ) : (
          <div className="overflow-x-auto lg:overflow-visible">
            <table className="w-full min-w-[780px] text-start text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-xs font-medium text-slate-500">
                  <th className="px-4 py-3 text-start">{labels.ticker}</th>
                  <th className="px-4 py-3 text-start">{labels.date}</th>
                  <th className="px-4 py-3 text-end">{labels.unitsLabel}</th>
                  <th className="px-4 py-3 text-end">{labels.totalPaid}</th>
                  <th className="px-4 py-3 text-end">{labels.valueCol}</th>
                  <th className="px-4 py-3 text-end">{labels.estimatedTaxes}</th>
                  <th className="px-4 py-3 text-end">{labels.netProfit}</th>
                  <th className="px-4 py-3 text-end">{labels.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {state.esppLots.map((lot) => {
                  const lotTax = calculateEsppFromUnits({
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
                  const lotAlreadyPaid = lot.benefitTaxPaid
                    ? lotTax.incomeTaxOnDiscountILS + lotTax.bituachLeumiILS
                    : 0;
                  const lotDueAtSale = Math.max(0, lotTax.totalTaxILS - lotAlreadyPaid);

                  return (
                    <tr key={lot.id}>
                      <td className="px-4 py-3">
                        <div className="flex flex-col gap-0.5">
                          <span className="font-semibold text-slate-900">{lot.ticker}</span>
                          {lot.benefitTaxPaid && (
                            <span className="w-fit rounded-full bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                              {labels.paidBadge}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {formatDate(lot.purchaseDate, state.language)}
                      </td>
                      <td className="px-4 py-3 text-end tabular-nums text-slate-900">
                        {lot.sharesPurchased}
                      </td>
                      <td className="px-4 py-3 text-end tabular-nums text-slate-600">
                        {formatILS(lot.actualCostILS, 0)}
                      </td>
                      <td className="px-4 py-3 text-end font-semibold tabular-nums text-slate-900">
                        {formatMoney(lotTax.grossSaleILS, state.currency, fxRate)}
                      </td>
                      <td className="px-4 py-3 text-end">
                        <button
                          type="button"
                          onClick={() => setTaxModalLot(lot)}
                          aria-label={labels.resultTitle}
                          className="inline-flex cursor-pointer items-center justify-end gap-1.5 rounded-sm px-1.5 py-0.5 transition hover:bg-slate-100 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                        >
                          <span className="font-semibold tabular-nums text-amber-600">
                            {formatMoney(lotDueAtSale, state.currency, fxRate)}
                          </span>
                          <Info className="h-3.5 w-3.5 text-slate-400" />
                        </button>
                      </td>
                      <td
                        className={`px-4 py-3 text-end font-bold tabular-nums ${
                          lotTax.netProfitILS >= 0 ? 'text-emerald-600' : 'text-red-600'
                        }`}
                      >
                        {formatMoney(lotTax.netProfitILS, state.currency, fxRate)}
                      </td>
                      <td className="px-4 py-3 text-end">
                        <div className="inline-flex items-center gap-1">
                          <button
                            onClick={() => handleEditLot(lot)}
                            title={labels.edit}
                            aria-label={labels.edit}
                            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-teal-600"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            onClick={() => setPendingDeleteLot(lot)}
                            title={labels.delete}
                            aria-label={labels.delete}
                            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={pendingDeleteLot !== null}
        title={isHe ? 'מחיקת מנת ESPP?' : 'Delete ESPP Lot?'}
        message={
          pendingDeleteLot
            ? isHe
              ? `האם אתה בטוח שברצונך למחוק את מנת ${pendingDeleteLot.ticker} מתאריך ${formatDate(pendingDeleteLot.purchaseDate, state.language)}? פעולה זו אינה הפיכה.`
              : `Are you sure you want to delete the ${pendingDeleteLot.ticker} lot from ${formatDate(pendingDeleteLot.purchaseDate, state.language)}? This action cannot be undone.`
            : ''
        }
        confirmLabel={labels.delete}
        cancelLabel={labels.cancel}
        onCancel={() => setPendingDeleteLot(null)}
        onConfirm={() => {
          if (pendingDeleteLot) {
            onDeleteLot(pendingDeleteLot.id);
          }
          setPendingDeleteLot(null);
        }}
      />

      {taxModalLot && (() => {
        const modalTax = calculateEsppFromUnits({
          unitsBought: taxModalLot.sharesPurchased,
          purchasePriceUSD: taxModalLot.purchasePriceUSD,
          purchaseDateFMVUSD: taxModalLot.purchaseDateFMVUSD,
          offeringStartFMVUSD: taxModalLot.offeringStartFMVUSD,
          salePriceUSD: taxModalLot.currentPriceUSD,
          fxAtPurchase: taxModalLot.fxAtPurchase,
          fxAtSale: fxRate,
          salary: state.salary,
          config: state.taxConfig,
        });
        const modalAlreadyPaid = taxModalLot.benefitTaxPaid
          ? modalTax.incomeTaxOnDiscountILS + modalTax.bituachLeumiILS
          : 0;
        const modalDueAtSale = Math.max(0, modalTax.totalTaxILS - modalAlreadyPaid);

        return createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/50 p-4 backdrop-blur-xs"
            role="dialog"
            aria-modal="true"
            aria-label={labels.resultTitle}
            onClick={() => setTaxModalLot(null)}
          >
            <div
              className="mx-auto w-full max-w-[min(100%,20rem)] rounded-md border border-slate-200 bg-white p-4 text-start text-sm shadow-xl dark:border-slate-700 dark:bg-[#0e141b]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2.5 dark:border-slate-700">
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {labels.resultTitle}
                  </h3>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {taxModalLot.ticker} · {formatDate(taxModalLot.purchaseDate, state.language)} ·{' '}
                    {taxModalLot.sharesPurchased} {isHe ? 'מניות' : 'shares'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setTaxModalLot(null)}
                  aria-label={labels.cancel}
                  className="shrink-0 rounded-md p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-3 space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                <div className="flex justify-between gap-3">
                  <span>{labels.discountOrdinary}</span>
                  <span className="font-medium text-slate-900 tabular-nums dark:text-slate-100">
                    {formatMoney(modalTax.discountBenefitILS, state.currency, fxRate)}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span>
                    {modalTax.capitalLossILS > 0 ? labels.capitalLoss : labels.postPurchaseGain}
                  </span>
                  <span className="font-medium text-slate-900 tabular-nums dark:text-slate-100">
                    {modalTax.capitalLossILS > 0
                      ? `-${formatMoney(modalTax.capitalLossILS, state.currency, fxRate)}`
                      : formatMoney(modalTax.capitalGainILS, state.currency, fxRate)}
                  </span>
                </div>

                <div className="my-2 border-t border-slate-100 dark:border-slate-700/70" />

                <div className="flex justify-between gap-3">
                  <span>{labels.incomeTax}</span>
                  <span className="tabular-nums">
                    {formatMoney(modalTax.incomeTaxOnDiscountILS, state.currency, fxRate)}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span>{labels.blTax}</span>
                  <span className="tabular-nums">
                    {formatMoney(modalTax.bituachLeumiILS, state.currency, fxRate)}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span>{labels.cgtTax}</span>
                  <span className="tabular-nums">
                    {formatMoney(modalTax.capitalGainsTaxILS, state.currency, fxRate)}
                  </span>
                </div>
                {modalTax.masYesefILS > 0 && (
                  <div className="flex justify-between gap-3 text-red-600">
                    <span>{labels.masYesef}</span>
                    <span className="tabular-nums">
                      {formatMoney(modalTax.masYesefILS, state.currency, fxRate)}
                    </span>
                  </div>
                )}

                {taxModalLot.benefitTaxPaid && (
                  <>
                    <div className="my-2 border-t border-slate-100 dark:border-slate-700/70" />
                    <div className="flex justify-between gap-3 text-emerald-600">
                      <span>{labels.alreadyPaid}</span>
                      <span className="tabular-nums">
                        {formatMoney(modalAlreadyPaid, state.currency, fxRate)}
                      </span>
                    </div>
                    <div className="flex justify-between gap-3 font-semibold text-amber-600">
                      <span>{labels.dueAtSale}</span>
                      <span className="tabular-nums">
                        {formatMoney(modalDueAtSale, state.currency, fxRate)}
                      </span>
                    </div>
                  </>
                )}

                <div className="my-2 border-t border-slate-200 dark:border-slate-700" />

                <div className="flex justify-between gap-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <span>{labels.estimatedTaxes}</span>
                  <span className="tabular-nums">
                    {formatMoney(modalTax.totalTaxILS, state.currency, fxRate)}
                  </span>
                </div>
                <div className="flex justify-between gap-3 text-sm font-bold text-emerald-600">
                  <span>{labels.netProfit}</span>
                  <span className="tabular-nums">
                    {formatMoney(modalTax.netProfitILS, state.currency, fxRate)}
                  </span>
                </div>
              </div>
            </div>
          </div>,
          document.body
        );
      })()}
    </div>
  );
}
