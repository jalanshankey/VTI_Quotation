import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  Boxes,
  CheckCircle2,
  Database,
  FilePlus2,
  FileText,
  IndianRupee,
  ShieldAlert,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { PriceBankEntry, QuotationRecord, QuoteStatus, ValveFamily } from '../types/vti';
import { FAMILY_META, FAMILY_ORDER } from '../data/vtiDefaults';
import {
  detectPriceAnomalies,
  formatCurrency,
  getQuoteTotals,
  groupItemsByFamily,
} from '../utils/quoteHelpers';

interface DashboardViewProps {
  quotations: QuotationRecord[];
  priceBank: PriceBankEntry[];
  onOpenQuote: (id: string) => void;
  onNavigateIntake: () => void;
  onNavigateQuotations: () => void;
  onNavigatePriceBank: () => void;
}

const STATUS_LABELS: Record<QuoteStatus, string> = {
  draft: 'Draft',
  technical_submitted: 'Technical Submitted',
  priced: 'Priced',
  sent: 'Sent',
};

const STATUS_COLORS: Record<QuoteStatus, string> = {
  draft: '#64748b',
  technical_submitted: '#2563eb',
  priced: '#059669',
  sent: '#0f766e',
};

const STATUS_TEXT_CLASS: Record<QuoteStatus, string> = {
  draft: 'text-slate-600',
  technical_submitted: 'text-blue-700',
  priced: 'text-emerald-700',
  sent: 'text-teal-700',
};

const FAMILY_COLORS: Record<ValveFamily, string> = {
  BFV: '#0ea5e9',
  BALL: '#2563eb',
  CHECK: '#4f46e5',
  GLOBE: '#0d9488',
  PLUG: '#7c3aed',
  GATE: '#1e3a8a',
  SLUICE_GATE: '#d97706',
};

function formatCompactInr(value: number): string {
  if (value >= 1_00_00_000) {
    return `₹${(value / 1_00_00_000).toFixed(2)} Cr`;
  }
  if (value >= 1_00_000) {
    return `₹${(value / 1_00_000).toFixed(1)} L`;
  }
  if (value >= 1_000) {
    return `₹${(value / 1_000).toFixed(0)}k`;
  }
  return `₹${Math.round(value)}`;
}

function shortenCustomer(name: string): string {
  const cleaned = name
    .replace(/LIMITED|LTD\.?|PVT\.?|PRIVATE|TRADING|COMPANY|INDUSTRIES/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.length > 20 ? `${cleaned.slice(0, 19)}…` : cleaned;
}

interface CustomTooltipPayloadItem {
  name?: string;
  value?: number;
  color?: string;
  payload?: Record<string, unknown>;
}

function FamilyTooltip({
  active,
  payload,
  mode,
}: {
  active?: boolean;
  payload?: CustomTooltipPayloadItem[];
  mode: 'qty' | 'value' | 'lines';
}) {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0].payload as {
    fullLabel: string;
    suffix: string;
    qty: number;
    lines: number;
    value: number;
    color: string;
  };
  return (
    <div className="bg-slate-900 text-white rounded-lg px-3.5 py-2.5 shadow-lg border border-slate-700 text-xs">
      <div className="flex items-center gap-2 font-semibold mb-1.5">
        <span
          className="w-2.5 h-2.5 rounded-sm shrink-0"
          style={{ backgroundColor: row.color }}
        />
        <span>
          {row.fullLabel} (-{row.suffix})
        </span>
      </div>
      <div className="space-y-1 font-mono tabular-nums text-slate-200">
        <div className={`flex justify-between gap-5 ${mode === 'qty' ? 'text-white font-semibold' : ''}`}>
          <span className="font-sans text-slate-400">Valve Qty</span>
          <span>{row.qty} nos</span>
        </div>
        <div className={`flex justify-between gap-5 ${mode === 'lines' ? 'text-white font-semibold' : ''}`}>
          <span className="font-sans text-slate-400">BOQ Rows</span>
          <span>{row.lines}</span>
        </div>
        <div className={`flex justify-between gap-5 ${mode === 'value' ? 'text-white font-semibold' : ''}`}>
          <span className="font-sans text-slate-400">INR Value</span>
          <span>{row.value > 0 ? formatCurrency(row.value, 'INR') : 'Unpriced'}</span>
        </div>
      </div>
    </div>
  );
}

function CustomerTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: CustomTooltipPayloadItem[];
}) {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0].payload as {
    fullCustomer: string;
    quoteRef: string;
    pricedQty: number;
    unpricedQty: number;
    regretQty: number;
    totalValue: number;
    currency: 'INR' | 'USD' | 'AED';
  };
  return (
    <div className="bg-slate-900 text-white rounded-lg px-3.5 py-2.5 shadow-lg border border-slate-700 text-xs max-w-[260px]">
      <div className="font-semibold text-white truncate">{row.fullCustomer}</div>
      <div className="text-slate-400 text-[11px] mb-1.5 font-mono">{row.quoteRef}</div>
      <div className="space-y-1 font-mono tabular-nums">
        <div className="flex justify-between gap-4">
          <span className="font-sans text-emerald-300">Priced Qty</span>
          <span>{row.pricedQty}</span>
        </div>
        <div className="flex justify-between gap-4">
          <span className="font-sans text-blue-300">Technical / Unpriced</span>
          <span>{row.unpricedQty}</span>
        </div>
        {row.regretQty > 0 && (
          <div className="flex justify-between gap-4">
            <span className="font-sans text-rose-300">Regret Qty</span>
            <span>{row.regretQty}</span>
          </div>
        )}
        <div className="flex justify-between gap-4 pt-1 border-t border-slate-700 text-white font-semibold">
          <span className="font-sans text-slate-300">Total Value</span>
          <span>
            {row.totalValue > 0 ? formatCurrency(row.totalValue, row.currency) : 'Unpriced'}
          </span>
        </div>
      </div>
    </div>
  );
}

export function DashboardView({
  quotations,
  priceBank,
  onOpenQuote,
  onNavigateIntake,
  onNavigateQuotations,
  onNavigatePriceBank,
}: DashboardViewProps) {
  const [familyMetric, setFamilyMetric] = useState<'qty' | 'value' | 'lines'>('qty');
  const [donutMode, setDonutMode] = useState<'value' | 'status'>('value');

  const analytics = useMemo(() => {
    let totalLines = 0;
    let totalQty = 0;
    let pricedLines = 0;
    let regretLines = 0;
    let inrPipeline = 0;
    let missingDocs = 0;
    let rateAnomalies = 0;
    let highRisks = 0;
    let mediumRisks = 0;
    let deviationsCount = 0;

    let priorityQuoteId: string | null = null;
    let priorityScore = -1;
    let priorityQuoteRef = '';

    const familyMap = new Map<
      ValveFamily,
      { qty: number; lines: number; value: number }
    >();
    for (const fam of FAMILY_ORDER) {
      familyMap.set(fam, { qty: 0, lines: 0, value: 0 });
    }

    const statusCounts: Record<QuoteStatus, number> = {
      draft: 0,
      technical_submitted: 0,
      priced: 0,
      sent: 0,
    };

    const customerRows: Array<{
      id: string;
      name: string;
      fullCustomer: string;
      quoteRef: string;
      pricedQty: number;
      unpricedQty: number;
      regretQty: number;
      totalValue: number;
      currency: 'INR' | 'USD' | 'AED';
    }> = [];

    for (const q of quotations) {
      const t = getQuoteTotals(q.items);
      totalLines += q.items.length;
      totalQty += t.totalQty;
      statusCounts[q.status] += 1;

      if (q.currency === 'INR') {
        inrPipeline += t.totalValue;
      }

      const qMissing = q.missingDocuments.filter((m) => !m.resolved).length;
      const qAnom = detectPriceAnomalies(q.items).length;
      const qHigh = q.complianceRisks.filter((r) => r.severity === 'high').length;
      const qMed = q.complianceRisks.filter((r) => r.severity === 'medium').length;

      missingDocs += qMissing;
      rateAnomalies += qAnom;
      highRisks += qHigh;
      mediumRisks += qMed;
      deviationsCount += q.deviations.length;

      const score = qMissing * 2 + qAnom * 3 + qHigh * 2;
      if (score > priorityScore) {
        priorityScore = score;
        priorityQuoteId = q.id;
        priorityQuoteRef = `${q.baseRef}${q.revisionNo > 0 ? ` Rev ${q.revisionNo}` : ''}`;
      }

      let pricedQty = 0;
      let unpricedQty = 0;
      let regretQty = 0;

      for (const item of q.items) {
        const famBucket = familyMap.get(item.family);
        if (famBucket) {
          famBucket.qty += item.qty;
          famBucket.lines += 1;
          if (q.currency === 'INR' && !item.isRegret && item.unitPrice && item.unitPrice > 0) {
            famBucket.value += item.qty * item.unitPrice;
          }
        }
        if (item.isRegret) {
          regretLines += 1;
          regretQty += item.qty;
        } else if (item.unitPrice !== null && item.unitPrice > 0) {
          pricedLines += 1;
          pricedQty += item.qty;
        } else {
          unpricedQty += item.qty;
        }
      }

      customerRows.push({
        id: q.id,
        name: shortenCustomer(q.customerCompany),
        fullCustomer: q.customerCompany,
        quoteRef: `${q.baseRef}${q.revisionNo > 0 ? ` Rev ${q.revisionNo}` : ''}`,
        pricedQty,
        unpricedQty,
        regretQty,
        totalValue: t.totalValue,
        currency: q.currency,
      });
    }

    const familyData = FAMILY_ORDER.map((fam) => {
      const bucket = familyMap.get(fam)!;
      return {
        family: fam,
        label: FAMILY_META[fam].shortLabel,
        fullLabel: FAMILY_META[fam].label,
        suffix: FAMILY_META[fam].suffix,
        qty: bucket.qty,
        lines: bucket.lines,
        value: bucket.value,
        color: FAMILY_COLORS[fam],
      };
    }).filter((d) => d.lines > 0 || d.qty > 0);

    const valueDonutData = familyData
      .filter((d) => d.value > 0)
      .sort((a, b) => b.value - a.value)
      .map((d) => ({
        name: d.fullLabel,
        value: d.value,
        color: d.color,
      }));

    const statusDonutData = (Object.keys(STATUS_LABELS) as QuoteStatus[])
      .map((st) => ({
        name: STATUS_LABELS[st],
        value: statusCounts[st],
        color: STATUS_COLORS[st],
      }))
      .filter((d) => d.value > 0);

    const complianceData = [
      { name: 'Missing Docs', count: missingDocs, color: '#dc2626' },
      { name: 'High Risks', count: highRisks, color: '#ea580c' },
      { name: 'Rate Flags', count: rateAnomalies, color: '#d97706' },
      { name: 'Medium Risks', count: mediumRisks, color: '#2563eb' },
      { name: 'Deviations', count: deviationsCount, color: '#0d9488' },
    ];

    const openFlags = missingDocs + rateAnomalies + highRisks;
    const activeNonRegret = Math.max(1, totalLines - regretLines);
    const pricedCoveragePct = Math.round((pricedLines / activeNonRegret) * 100);

    return {
      totalLines,
      totalQty,
      pricedLines,
      regretLines,
      pricedCoveragePct,
      inrPipeline,
      openFlags,
      missingDocs,
      rateAnomalies,
      highRisks,
      mediumRisks,
      deviationsCount,
      familyData,
      valueDonutData,
      statusDonutData,
      complianceData,
      customerRows: customerRows.slice(0, 6),
      priorityQuoteId,
      priorityQuoteRef,
    };
  }, [quotations]);

  const activeDonutData =
    donutMode === 'value' && analytics.valueDonutData.length > 0
      ? analytics.valueDonutData
      : analytics.statusDonutData;

  const activeDonutTotal = activeDonutData.reduce((sum, item) => sum + item.value, 0);

  const familyTotalForMetric = analytics.familyData.reduce(
    (sum, item) =>
      sum +
      (familyMetric === 'qty'
        ? item.qty
        : familyMetric === 'value'
          ? item.value
          : item.lines),
    0
  );

  const topFamily = [...analytics.familyData].sort((a, b) => {
    const av = familyMetric === 'qty' ? a.qty : familyMetric === 'value' ? a.value : a.lines;
    const bv = familyMetric === 'qty' ? b.qty : familyMetric === 'value' ? b.value : b.lines;
    return bv - av;
  })[0];

  const topFamilyVal = topFamily
    ? familyMetric === 'qty'
      ? topFamily.qty
      : familyMetric === 'value'
        ? topFamily.value
        : topFamily.lines
    : 0;

  return (
    <div className="space-y-6">
      {/* Executive Command Banner */}
      <section className="relative overflow-hidden rounded-xl bg-gradient-to-br from-[#0b1a36] via-[#132c59] to-[#1d4ed8] text-white shadow-sm">
        <div className="hero-grid absolute inset-0 pointer-events-none" />
        <div className="relative px-6 py-6 sm:px-8 sm:py-7 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="max-w-2xl">
            <h1 className="text-2xl sm:text-[26px] font-semibold tracking-tight text-white">
              Quotation Command Center
            </h1>
            <p className="text-sm text-blue-100/90 mt-1.5 leading-relaxed">
              Track customer RFQs, valve family volumes, pricing coverage, and tender compliance risks across Valve-Tech Industries India &amp; UAE.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-blue-100/85">
              <span>
                <strong className="font-mono tabular-nums text-white font-semibold">
                  {analytics.pricedCoveragePct}%
                </strong>{' '}
                lines priced
              </span>
              <span aria-hidden="true" className="text-blue-300/40">
                |
              </span>
              <span>
                <strong className="font-mono tabular-nums text-white font-semibold">
                  {priceBank.length}
                </strong>{' '}
                historical rates indexed
              </span>
              <span aria-hidden="true" className="text-blue-300/40">
                |
              </span>
              <span>
                <strong className="font-mono tabular-nums text-white font-semibold">
                  {analytics.deviationsCount}
                </strong>{' '}
                drafted deviation clauses
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onNavigatePriceBank}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium text-blue-50 bg-white/10 hover:bg-white/20 border border-white/20 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Database className="w-3.5 h-3.5" />
              Browse Price Bank
            </button>
            <button
              type="button"
              onClick={onNavigateIntake}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-[#0b1a36] bg-white hover:bg-blue-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap shadow-sm"
            >
              <FilePlus2 className="w-3.5 h-3.5 text-[#1e3a8a]" />
              Analyze New RFQ
            </button>
          </div>
        </div>
      </section>

      {/* KPI Strip with Distinct Color Wells */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between transition-colors hover:border-blue-300">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-xs font-medium text-slate-500">Saved Quotations</div>
              <div className="text-3xl font-semibold text-slate-900 font-mono tabular-nums mt-2 leading-none">
                {quotations.length}
              </div>
            </div>
            <div className="w-10 h-10 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
              <FileText className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
            <span>{analytics.totalLines} BOQ line items</span>
            <span className="font-mono tabular-nums text-blue-700 font-medium">
              {analytics.regretLines} regret
            </span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between transition-colors hover:border-teal-300">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-xs font-medium text-slate-500">Total Valve Quantity</div>
              <div className="text-3xl font-semibold text-slate-900 font-mono tabular-nums mt-2 leading-none">
                {analytics.totalQty}
              </div>
            </div>
            <div className="w-10 h-10 rounded-lg bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
              <Boxes className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
            <span>Across {analytics.familyData.length} valve families</span>
            <span className="font-mono tabular-nums text-teal-700 font-medium">
              {analytics.pricedCoveragePct}% priced
            </span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between transition-colors hover:border-emerald-300">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-medium text-slate-500">Priced INR Pipeline</div>
              <div className="text-2xl sm:text-[26px] font-semibold text-emerald-800 font-mono tabular-nums mt-2 leading-none truncate">
                {formatCurrency(analytics.inrPipeline, 'INR')}
              </div>
            </div>
            <div className="w-10 h-10 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <IndianRupee className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
            <span>Active priced value</span>
            <span className="font-mono tabular-nums text-emerald-700 font-medium">
              {formatCompactInr(analytics.inrPipeline)}
            </span>
          </div>
        </div>

        <div
          className={`bg-white border rounded-xl p-5 flex flex-col justify-between transition-colors ${
            analytics.openFlags > 0
              ? 'border-amber-200 hover:border-amber-300'
              : 'border-slate-200 hover:border-emerald-300'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-xs font-medium text-slate-500">Open Review Flags</div>
              <div
                className={`text-3xl font-semibold font-mono tabular-nums mt-2 leading-none ${
                  analytics.openFlags > 0 ? 'text-amber-700' : 'text-emerald-700'
                }`}
              >
                {analytics.openFlags}
              </div>
            </div>
            <div
              className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                analytics.openFlags > 0
                  ? 'bg-amber-50 text-amber-700'
                  : 'bg-emerald-50 text-emerald-700'
              }`}
            >
              {analytics.openFlags > 0 ? (
                <ShieldAlert className="w-5 h-5" />
              ) : (
                <CheckCircle2 className="w-5 h-5" />
              )}
            </div>
          </div>
          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
            <span>
              {analytics.missingDocs} docs · {analytics.highRisks} high · {analytics.rateAnomalies} rate
            </span>
            {analytics.priorityQuoteId && analytics.openFlags > 0 && (
              <button
                type="button"
                onClick={() => onOpenQuote(analytics.priorityQuoteId!)}
                className="text-amber-700 hover:text-amber-900 font-medium inline-flex items-center gap-0.5 cursor-pointer whitespace-nowrap"
              >
                Review
                <ArrowUpRight className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Primary Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Chart 1: Valve Family Distribution */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-blue-700" />
                Valve Portfolio by Family
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Compare volume, BOQ rows, and priced INR value across split groups (-A to -G).
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0">
              {(
                [
                  ['qty', 'Qty'],
                  ['value', 'INR Value'],
                  ['lines', 'Rows'],
                ] as Array<['qty' | 'value' | 'lines', string]>
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setFamilyMetric(mode)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    familyMetric === mode
                      ? 'bg-white text-blue-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {analytics.familyData.length === 0 ? (
            <div className="flex-1 min-h-[260px] flex items-center justify-center text-sm text-slate-500">
              Add a quotation to visualize valve families.
            </div>
          ) : (
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={analytics.familyData}
                  margin={{ top: 10, right: 12, left: familyMetric === 'value' ? 12 : -10, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: '#475569', fontSize: 12 }}
                    axisLine={{ stroke: '#cbd5e1' }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: '#64748b', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v: number) =>
                      familyMetric === 'value' ? formatCompactInr(v) : String(v)
                    }
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(30, 58, 138, 0.05)' }}
                    content={<FamilyTooltip mode={familyMetric} />}
                  />
                  <Bar
                    dataKey={familyMetric}
                    radius={[6, 6, 0, 0]}
                    maxBarSize={56}
                  >
                    {analytics.familyData.map((entry) => (
                      <Cell key={entry.family} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          {topFamily && familyTotalForMetric > 0 && (
            <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <div className="flex items-center gap-2">
                <span
                  className="w-2.5 h-2.5 rounded-sm shrink-0"
                  style={{ backgroundColor: topFamily.color }}
                />
                <span>
                  Top family: <strong className="text-slate-900">{topFamily.fullLabel}</strong>
                </span>
              </div>
              <span className="font-mono tabular-nums text-slate-800 font-medium">
                {Math.round((topFamilyVal / familyTotalForMetric) * 100)}% of total{' '}
                {familyMetric === 'qty'
                  ? 'valve qty'
                  : familyMetric === 'value'
                    ? 'INR value'
                    : 'BOQ rows'}
              </span>
            </div>
          )}
        </section>

        {/* Chart 2: Donut Breakdown */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                {donutMode === 'value' && analytics.valueDonutData.length > 0
                  ? 'Value Share by Family'
                  : 'Offers by Stage'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {donutMode === 'value' && analytics.valueDonutData.length > 0
                  ? 'Distribution of currently priced INR offers.'
                  : 'Count of quotations across proposal stages.'}
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0">
              <button
                type="button"
                onClick={() => setDonutMode('value')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  donutMode === 'value'
                    ? 'bg-white text-blue-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Value
              </button>
              <button
                type="button"
                onClick={() => setDonutMode('status')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  donutMode === 'status'
                    ? 'bg-white text-blue-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Status
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-4 items-center flex-1">
            <div className="relative h-[220px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={activeDonutData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={62}
                    outerRadius={88}
                    paddingAngle={2.5}
                    stroke="#ffffff"
                    strokeWidth={2}
                  >
                    {activeDonutData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(val: unknown) => {
                      const n = Number(val || 0);
                      return donutMode === 'value' && analytics.valueDonutData.length > 0
                        ? formatCurrency(n, 'INR')
                        : `${n} quote${n === 1 ? '' : 's'}`;
                    }}
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      border: '1px solid #334155',
                      borderRadius: '8px',
                      color: '#ffffff',
                      fontSize: '12px',
                    }}
                    itemStyle={{ color: '#e2e8f0' }}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <span className="text-[11px] text-slate-500">
                  {donutMode === 'value' && analytics.valueDonutData.length > 0
                    ? 'INR Total'
                    : 'Total Offers'}
                </span>
                <span className="text-base font-semibold text-slate-900 font-mono tabular-nums mt-0.5">
                  {donutMode === 'value' && analytics.valueDonutData.length > 0
                    ? formatCompactInr(activeDonutTotal)
                    : activeDonutTotal}
                </span>
              </div>
            </div>

            <div className="space-y-2.5 text-xs">
              {activeDonutData.map((entry) => {
                const pct =
                  activeDonutTotal > 0
                    ? Math.round((entry.value / activeDonutTotal) * 100)
                    : 0;
                return (
                  <div key={entry.name} className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: entry.color }}
                      />
                      <span className="text-slate-700 truncate">{entry.name}</span>
                    </div>
                    <div className="font-mono tabular-nums text-right shrink-0">
                      <span className="font-semibold text-slate-900">
                        {donutMode === 'value' && analytics.valueDonutData.length > 0
                          ? formatCompactInr(entry.value)
                          : entry.value}
                      </span>
                      <span className="text-slate-400 ml-1.5 w-8 inline-block">{pct}%</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </div>

      {/* Secondary Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
        {/* Chart 3: Customer Volume & Pricing Coverage */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Customer Valve Volume &amp; Pricing Coverage
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Shows priced vs. unpriced technical quantities per active enquiry.
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-emerald-600" />
                Priced
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-blue-600" />
                Unpriced
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-rose-500" />
                Regret
              </span>
            </div>
          </div>

          <div className="h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={analytics.customerRows}
                layout="vertical"
                margin={{ top: 4, right: 16, left: 10, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                <XAxis
                  type="number"
                  tick={{ fill: '#64748b', fontSize: 11 }}
                  axisLine={{ stroke: '#cbd5e1' }}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={122}
                  tick={{ fill: '#334155', fontSize: 11.5 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(15, 23, 42, 0.04)' }}
                  content={<CustomerTooltip />}
                />
                <Bar dataKey="pricedQty" stackId="a" fill="#059669" maxBarSize={28} />
                <Bar dataKey="unpricedQty" stackId="a" fill="#2563eb" maxBarSize={28} />
                <Bar
                  dataKey="regretQty"
                  stackId="a"
                  fill="#f43f5e"
                  radius={[0, 5, 5, 0]}
                  maxBarSize={28}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Chart 4: Compliance & Review Risk Breakdown */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Compliance &amp; Review Profile
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Aggregated tender gaps, pricing anomalies, and drafted deviations.
              </p>
            </div>
            {analytics.priorityQuoteId && analytics.openFlags > 0 && (
              <button
                type="button"
                onClick={() => onOpenQuote(analytics.priorityQuoteId!)}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-800 hover:text-blue-950 cursor-pointer whitespace-nowrap"
              >
                Open {analytics.priorityQuoteRef}
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={analytics.complianceData}
                layout="vertical"
                margin={{ top: 4, right: 20, left: 6, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                <XAxis
                  type="number"
                  allowDecimals={false}
                  tick={{ fill: '#64748b', fontSize: 11 }}
                  axisLine={{ stroke: '#cbd5e1' }}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={102}
                  tick={{ fill: '#334155', fontSize: 11.5 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(15, 23, 42, 0.04)' }}
                  formatter={(v: unknown) => [`${Number(v || 0)} items`, 'Count']}
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    border: '1px solid #334155',
                    borderRadius: '8px',
                    color: '#ffffff',
                    fontSize: '12px',
                  }}
                  itemStyle={{ color: '#e2e8f0' }}
                />
                <Bar dataKey="count" radius={[0, 6, 6, 0]} maxBarSize={24}>
                  {analytics.complianceData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Active Quotations Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 bg-slate-50/70">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Active Quotations &amp; Reference Templates
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Click any quotation to edit valve specs, enter rates, or export A4 PDF &amp; Excel.
            </p>
          </div>
          <button
            type="button"
            onClick={onNavigateQuotations}
            className="text-xs font-semibold text-blue-800 hover:text-blue-950 hover:underline cursor-pointer"
          >
            View all quotations
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/50 text-xs text-slate-500 font-medium">
                <th className="py-2.5 px-5 text-left">Quote Ref</th>
                <th className="py-2.5 px-4 text-left">Customer / Project</th>
                <th className="py-2.5 px-4 text-left">Families</th>
                <th className="py-2.5 px-4 text-left w-40">Pricing Progress</th>
                <th className="py-2.5 px-4 text-right">Qty</th>
                <th className="py-2.5 px-4 text-right">Value</th>
                <th className="py-2.5 px-4 text-left">Status &amp; Flags</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {quotations.slice(0, 6).map((q) => {
                const totals = getQuoteTotals(q.items);
                const families = groupItemsByFamily(q.items);
                const anomCount = detectPriceAnomalies(q.items).length;
                const missCount = q.missingDocuments.filter((m) => !m.resolved).length;
                const nonRegret = q.items.filter((i) => !i.isRegret);
                const pricedCount = nonRegret.filter(
                  (i) => i.unitPrice !== null && i.unitPrice > 0
                ).length;
                const pct =
                  nonRegret.length > 0
                    ? Math.round((pricedCount / nonRegret.length) * 100)
                    : 0;

                return (
                  <tr
                    key={q.id}
                    onClick={() => onOpenQuote(q.id)}
                    className="hover:bg-blue-50/40 transition-colors cursor-pointer"
                  >
                    <td className="py-3.5 px-5 align-top whitespace-nowrap">
                      <div className="font-mono text-xs font-semibold text-blue-900">
                        {q.baseRef}
                        {q.revisionNo > 0 ? ` Rev ${q.revisionNo}` : ''}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                        {q.quoteDate}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 align-top">
                      <div className="font-medium text-slate-900 text-sm">
                        {q.customerCompany}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {q.projectName || q.enquiryRef}
                        {q.isSampleTemplate ? ' · Reference template' : ''}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 align-top text-xs text-slate-600">
                      {families.map((f) => FAMILY_META[f.family].shortLabel).join(' · ')}
                    </td>
                    <td className="py-3.5 px-4 align-top">
                      <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-600 mb-1">
                        <span>
                          {pricedCount}/{nonRegret.length} rows
                        </span>
                        <span className={pct === 100 ? 'text-emerald-700 font-semibold' : ''}>
                          {pct}%
                        </span>
                      </div>
                      <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            pct === 100
                              ? 'bg-emerald-600'
                              : pct > 0
                                ? 'bg-blue-600'
                                : 'bg-slate-300'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </td>
                    <td className="py-3.5 px-4 align-top text-right font-mono tabular-nums text-xs text-slate-900">
                      {totals.totalQty}
                    </td>
                    <td className="py-3.5 px-4 align-top text-right font-mono tabular-nums text-xs font-semibold text-slate-900 whitespace-nowrap">
                      {totals.totalValue > 0 ? (
                        formatCurrency(totals.totalValue, q.currency)
                      ) : (
                        <span className="text-slate-400 font-normal">Unpriced</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 align-top text-xs">
                      <div className={`font-semibold ${STATUS_TEXT_CLASS[q.status]}`}>
                        {STATUS_LABELS[q.status]}
                      </div>
                      {(anomCount > 0 || missCount > 0) && (
                        <div className="inline-flex items-center gap-1 text-[11px] text-amber-700 mt-0.5">
                          <AlertTriangle className="w-3 h-3 shrink-0" />
                          {[
                            anomCount > 0 ? `${anomCount} rate flag` : '',
                            missCount > 0 ? `${missCount} missing doc` : '',
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
