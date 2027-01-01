import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ClipboardPaste,
  Download,
  FileSpreadsheet,
  Filter,
  GitBranch,
  Hash,
  History,
  Layers,
  Plus,
  Printer,
  RefreshCw,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import {
  CurrencyCode,
  PriceBankEntry,
  QuotationRecord,
  QuoteStatus,
  ValveFamily,
  ValveLineItem,
  WorkspaceSettings,
} from '../types/vti';
import { decodeVtiTag, FAMILY_META, FAMILY_ORDER } from '../data/vtiDefaults';
import {
  detectPriceAnomalies,
  exportFamilyCsv,
  exportQuotationToXlsx,
  findHistoricalMatches,
  formatCurrency,
  generateId,
  getFamilyQuoteRef,
  getNormalizedSpecKey,
  getQuoteTotals,
  groupItemsByFamily,
  normalizeQuoteItems,
} from '../utils/quoteHelpers';
import { autoSegregateItemsFromDetails } from '../utils/localRfqParser';
import {
  buildCodeWithOverrides,
  codifyLineItemFields,
  decodeVtiCode,
  generateVtiCode,
} from '../utils/vtiCodifier';
import { CodifierSegmentKey } from '../data/vtiCodifierTables';
import { CompliancePanel } from './CompliancePanel';
import { PrintableQuotation } from './PrintableQuotation';

interface QuotationWorkspaceProps {
  quote: QuotationRecord;
  settings: WorkspaceSettings;
  priceBank: PriceBankEntry[];
  onBack: () => void;
  onUpdate: (next: QuotationRecord) => void;
  onCreateRevision: (quote: QuotationRecord) => void;
  onDelete: (id: string) => void;
}

type WorkspaceTab = 'items' | 'compliance' | 'terms' | 'preview';

export function QuotationWorkspace({
  quote,
  settings,
  priceBank,
  onBack,
  onUpdate,
  onCreateRevision,
  onDelete,
}: QuotationWorkspaceProps) {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('items');
  const [bidMode, setBidMode] = useState<'technical' | 'techno_commercial'>('techno_commercial');
  const [selectedFamily, setSelectedFamily] = useState<ValveFamily | 'ALL'>('ALL');
  const [printLayout, setPrintLayout] = useState<'combined' | 'by_family'>('combined');
  const [searchQuery, setSearchQuery] = useState('');
  const [showFilters, setShowFilters] = useState(true);
  const [specFilters, setSpecFilters] = useState<{
    bodyCover: string;
    sidePiece: string;
    trimPrimary: string;
    trimSeat: string;
    trimSecondary: string;
    operation: string;
    size: string;
    ratingClass: string;
  }>({
    bodyCover: 'ALL',
    sidePiece: 'ALL',
    trimPrimary: 'ALL',
    trimSeat: 'ALL',
    trimSecondary: 'ALL',
    operation: 'ALL',
    size: 'ALL',
    ratingClass: 'ALL',
  });
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [pasteRatesText, setPasteRatesText] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [inspectItemId, setInspectItemId] = useState<string | null>(null);
  const [segmentOverrides, setSegmentOverrides] = useState<
    Partial<Record<CodifierSegmentKey, string>>
  >({});

  const entity =
    settings.entities.find((e) => e.id === quote.entityId) || settings.entities[0];
  const signatory =
    settings.signatories.find((s) => s.id === quote.signatoryId) || settings.signatories[0];

  const grouped = useMemo(() => groupItemsByFamily(quote.items), [quote.items]);
  const anomalies = useMemo(() => detectPriceAnomalies(quote.items), [quote.items]);
  const totals = useMemo(() => getQuoteTotals(quote.items), [quote.items]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg(null), 3000);
  };

  const getFieldVal = (item: ValveLineItem, key: keyof typeof specFilters): string => {
    const raw = (item[key] || '').trim();
    return !raw || raw === '-' || raw === '—' ? '__EMPTY__' : raw;
  };

  const filterOptions = useMemo(() => {
    const keys: Array<keyof typeof specFilters> = [
      'bodyCover',
      'sidePiece',
      'trimPrimary',
      'trimSeat',
      'trimSecondary',
      'operation',
      'size',
      'ratingClass',
    ];
    const map = {} as Record<keyof typeof specFilters, string[]>;
    for (const k of keys) {
      const vals = new Set<string>();
      for (const item of quote.items) {
        vals.add(getFieldVal(item, k));
      }
      map[k] = Array.from(vals).sort((a, b) => {
        if (a === '__EMPTY__') return 1;
        if (b === '__EMPTY__') return -1;
        return a.localeCompare(b);
      });
    }
    return map;
  }, [quote.items]);

  const activeFilterCount = useMemo(
    () => Object.values(specFilters).filter((v) => v !== 'ALL').length,
    [specFilters]
  );

  const clearSpecFilters = () =>
    setSpecFilters({
      bodyCover: 'ALL',
      sidePiece: 'ALL',
      trimPrimary: 'ALL',
      trimSeat: 'ALL',
      trimSecondary: 'ALL',
      operation: 'ALL',
      size: 'ALL',
      ratingClass: 'ALL',
    });

  const visibleItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return quote.items.filter((item) => {
      if (selectedFamily !== 'ALL' && item.family !== selectedFamily) return false;
      for (const key of Object.keys(specFilters) as Array<keyof typeof specFilters>) {
        const chosen = specFilters[key];
        if (chosen !== 'ALL' && getFieldVal(item, key) !== chosen) return false;
      }
      if (!q) return true;
      return (
        (item.tagNo || '').toLowerCase().includes(q) ||
        (item.materialCode || '').toLowerCase().includes(q) ||
        (item.vtiCode || '').toLowerCase().includes(q) ||
        (item.valveType || '').toLowerCase().includes(q) ||
        (item.size || '').toLowerCase().includes(q) ||
        (item.ratingClass || '').toLowerCase().includes(q) ||
        (item.bodyCover || '').toLowerCase().includes(q) ||
        (item.sidePiece || '').toLowerCase().includes(q) ||
        (item.trimPrimary || '').toLowerCase().includes(q) ||
        (item.trimSeat || '').toLowerCase().includes(q) ||
        (item.trimSecondary || '').toLowerCase().includes(q) ||
        (item.operation || '').toLowerCase().includes(q) ||
        (item.application || '').toLowerCase().includes(q) ||
        (item.additionalRequirement || '').toLowerCase().includes(q)
      );
    });
  }, [quote.items, selectedFamily, specFilters, searchQuery]);

  const visibleTotals = useMemo(() => getQuoteTotals(visibleItems), [visibleItems]);

  const updateItem = (itemId: string, patch: Partial<ValveLineItem>) => {
    onUpdate({
      ...quote,
      items: quote.items.map((item) =>
        item.id === itemId ? { ...item, ...patch } : item
      ),
      updatedAt: new Date().toISOString(),
    });
  };

  const applyRateToMatchingSpec = (sourceItem: ValveLineItem) => {
    if (sourceItem.unitPrice === null || sourceItem.unitPrice <= 0) return;
    const key = getNormalizedSpecKey(sourceItem);
    let count = 0;
    const nextItems = quote.items.map((item) => {
      if (item.isRegret) return item;
      if (getNormalizedSpecKey(item) === key) {
        count += 1;
        return { ...item, unitPrice: sourceItem.unitPrice };
      }
      return item;
    });
    onUpdate({ ...quote, items: nextItems, updatedAt: new Date().toISOString() });
    showToast(`Applied ${formatCurrency(sourceItem.unitPrice, quote.currency)} to ${count} matching line item(s).`);
  };

  const standardizeAnomaly = (itemIds: string[], targetPrice: number) => {
    const idSet = new Set(itemIds);
    const nextItems = quote.items.map((item) =>
      idSet.has(item.id) ? { ...item, unitPrice: targetPrice } : item
    );
    onUpdate({ ...quote, items: nextItems, updatedAt: new Date().toISOString() });
    showToast(`Standardized ${itemIds.length} identical rows to ${formatCurrency(targetPrice, quote.currency)}.`);
  };

  const handleRunTypoCleanup = () => {
    const { items, totalFixes } = normalizeQuoteItems(quote.items);
    if (totalFixes === 0) {
      showToast('No recurring specification typos detected.');
      return;
    }
    onUpdate({ ...quote, items, updatedAt: new Date().toISOString() });
    showToast(`Normalized ${totalFixes} typo(s) across line item descriptions.`);
  };

  const handleParseDetailsIntoColumns = () => {
    const { items, updatedRows } = autoSegregateItemsFromDetails(quote.items);
    if (updatedRows === 0) {
      showToast('No additional Body / Side Piece / Obturator / Seat / Shaft / Operation values found in Details text.');
      return;
    }
    onUpdate({ ...quote, items, updatedAt: new Date().toISOString() });
    showToast(`Auto-filled structured columns on ${updatedRows} row(s) from Details/Description.`);
  };

  const handleGenerateAllVtiCodes = () => {
    let okCount = 0;
    let reviewCount = 0;
    let newCodeCount = 0;
    const nextItems = quote.items.map((item) => {
      if (item.isRegret) return item;
      const cod = codifyLineItemFields(item);
      if (cod.vtiCodeStatus === 'OK') okCount += 1;
      else if (cod.vtiCodeStatus === 'REVIEW REQUIRED') reviewCount += 1;
      else newCodeCount += 1;
      return { ...item, ...cod };
    });
    onUpdate({ ...quote, items: nextItems, updatedAt: new Date().toISOString() });
    showToast(
      `VTI codes generated: ${okCount} exact, ${reviewCount} review required (NA/conflict), ${newCodeCount} need new code.`
    );
  };

  const handleRegenerateSingleCode = (item: ValveLineItem) => {
    const cod = codifyLineItemFields(item);
    updateItem(item.id, cod);
    showToast(
      cod.vtiCode
        ? `Generated VTI code ${cod.vtiCode} (${cod.vtiCodeStatus}).`
        : `Could not finalize code (${cod.vtiCodeStatus}) — click Inspect for details.`
    );
  };

  const handleAddItem = () => {
    const fam: ValveFamily = selectedFamily === 'ALL' ? 'GATE' : selectedFamily;
    const meta = FAMILY_META[fam];
    const nextSr = quote.items.filter((i) => i.family === fam).length + 1;
    const baseItem: ValveLineItem = {
      id: generateId('item'),
      srNo: nextSr,
      tagNo: '',
      materialCode: '',
      valveMake: 'VTI (VALVE-TECH)',
      family: fam,
      valveType: fam === 'SLUICE_GATE' ? 'RECTANGULAR SLUICE GATE' : `${meta.label.toUpperCase()}`,
      qty: 1,
      application: 'NIL',
      designStd: '-',
      testingStd: '-',
      size: fam === 'SLUICE_GATE' ? '600 x 600 mm' : '2"',
      ratingClass: fam === 'SLUICE_GATE' ? '4.0 m Head' : '150#',
      endConnection: fam === 'SLUICE_GATE' ? 'Wall Mounted' : 'FLANGED END ASME B16.5 RF',
      bodyCover: 'ASTM A216 GR WCB',
      sidePiece: 'ASTM A216 GR WCB',
      trimPrimary: '13% CR',
      trimSeat: 'STELLITED',
      trimSecondary: fam === 'PLUG' ? '' : 'AISI SS 410',
      operation: 'HANDWHEEL OPERATED',
      additionalRequirement: '',
      unitPrice: null,
    };
    const newItem: ValveLineItem = { ...baseItem, ...codifyLineItemFields(baseItem) };
    onUpdate({
      ...quote,
      items: [...quote.items, newItem],
      updatedAt: new Date().toISOString(),
    });
  };

  const handleDeleteItem = (itemId: string) => {
    onUpdate({
      ...quote,
      items: quote.items.filter((i) => i.id !== itemId),
      updatedAt: new Date().toISOString(),
    });
  };

  const handlePasteRates = () => {
    const lines = pasteRatesText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0);
    if (lines.length === 0) return;

    const targetIds = visibleItems.map((i) => i.id);
    const idToRate = new Map<string, number | 'REGRET'>();

    lines.forEach((raw, idx) => {
      if (idx >= targetIds.length) return;
      if (/regret/i.test(raw)) {
        idToRate.set(targetIds[idx], 'REGRET');
        return;
      }
      const cleaned = raw.replace(/[^0-9.]/g, '');
      const num = parseFloat(cleaned);
      if (!Number.isNaN(num)) {
        idToRate.set(targetIds[idx], num);
      }
    });

    const nextItems = quote.items.map((item) => {
      const val = idToRate.get(item.id);
      if (val === undefined) return item;
      if (val === 'REGRET') {
        return { ...item, isRegret: true, unitPrice: null };
      }
      return { ...item, isRegret: false, unitPrice: val };
    });

    onUpdate({ ...quote, items: nextItems, updatedAt: new Date().toISOString() });
    setShowPasteBox(false);
    setPasteRatesText('');
    showToast(`Imported ${idToRate.size} unit rate(s) into visible rows.`);
  };

  const handlePrintPdf = () => {
    setActiveTab('preview');
    window.setTimeout(() => window.print(), 120);
  };

  const openComplianceCount =
    quote.missingDocuments.filter((m) => !m.resolved).length +
    quote.documentDiscrepancies.length +
    quote.complianceRisks.filter((r) => r.severity === 'high').length;

  const missingCustomerFields = useMemo(() => {
    const missing: string[] = [];
    if (!(quote.customerCompany || '').trim()) missing.push('Company');
    if (!(quote.customerAddress || '').trim()) missing.push('Address');
    if (!(quote.contactName || '').trim()) missing.push('Kind Attention');
    if (!(quote.contactEmail || '').trim()) missing.push('Email');
    if (!(quote.contactPhone || '').trim()) missing.push('Phone');
    return missing;
  }, [
    quote.customerCompany,
    quote.customerAddress,
    quote.contactName,
    quote.contactEmail,
    quote.contactPhone,
  ]);

  return (
    <div className="space-y-5">
      {/* Top Quote Header (hidden in print) */}
      <div className="no-print flex flex-col gap-4 border-b border-slate-200 pb-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBack}
              className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 rounded-lg transition-colors cursor-pointer shrink-0"
              aria-label="Back to quotations"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-semibold tracking-tight text-slate-900 font-mono">
                  {quote.baseRef}
                  {quote.revisionNo > 0 ? ` Rev ${quote.revisionNo}` : ''}
                </h1>
                <span className="text-xs text-slate-500">
                  · {quote.customerCompany || 'Untitled Customer'}
                </span>
                {quote.isSampleTemplate && (
                  <span className="text-xs text-slate-500">· Sample template</span>
                )}
              </div>
              <div className="text-xs text-slate-500 truncate mt-0.5">
                {quote.projectName || quote.enquiryRef || 'No project title'}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onCreateRevision(quote)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              <GitBranch className="w-3.5 h-3.5" />
              New Revision
            </button>
            <button
              type="button"
              onClick={() => exportQuotationToXlsx(quote, bidMode, printLayout)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Export Excel
            </button>
            <button
              type="button"
              onClick={handlePrintPdf}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-800 hover:bg-blue-900 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              Print / Save PDF
            </button>
          </div>
        </div>

        {/* Summary Strip & View Mode Controls */}
        <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
            {(
              [
                ['items', `Line Items (${quote.items.length})`],
                [
                  'compliance',
                  `Compliance & Deviations${openComplianceCount > 0 ? ` (${openComplianceCount})` : ''}`,
                ],
                ['terms', 'Customer & Terms'],
                ['preview', 'PDF Preview'],
              ] as Array<[WorkspaceTab, string]>
            ).map(([tab, label]) => (
              <button
                key={tab}
                type="button"
                onClick={() => setActiveTab(tab)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === tab
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
              <button
                type="button"
                onClick={() => setBidMode('technical')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  bidMode === 'technical'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Technical (QUOTED)
              </button>
              <button
                type="button"
                onClick={() => setBidMode('techno_commercial')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  bidMode === 'techno_commercial'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Techno-Commercial
              </button>
            </div>

            <select
              aria-label="Quotation currency"
              value={quote.currency}
              onChange={(e) =>
                onUpdate({
                  ...quote,
                  currency: e.target.value as CurrencyCode,
                  updatedAt: new Date().toISOString(),
                })
              }
              className="h-8 px-2.5 text-xs font-medium bg-white border border-slate-300 rounded-lg text-slate-800"
            >
              <option value="INR">INR</option>
              <option value="USD">USD</option>
              <option value="AED">AED</option>
            </select>

            <select
              aria-label="Quotation status"
              value={quote.status}
              onChange={(e) =>
                onUpdate({
                  ...quote,
                  status: e.target.value as QuoteStatus,
                  updatedAt: new Date().toISOString(),
                })
              }
              className="h-8 px-2.5 text-xs font-medium bg-white border border-slate-300 rounded-lg text-slate-800"
            >
              <option value="draft">Draft</option>
              <option value="technical_submitted">Technical Submitted</option>
              <option value="priced">Priced</option>
              <option value="sent">Sent to Client</option>
            </select>
          </div>
        </div>
      </div>

      {/* Transient Feedback */}
      {toastMsg && (
        <div className="no-print px-4 py-2.5 rounded-lg border border-blue-200 bg-blue-50 text-blue-900 text-xs font-medium">
          {toastMsg}
        </div>
      )}

      {/* Price Anomaly Banner */}
      {anomalies.length > 0 && activeTab !== 'preview' && (
        <div className="no-print bg-amber-50 border border-amber-200 rounded-lg p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-sm font-semibold text-amber-900">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            Price Consistency Alert ({anomalies.length} duplicate spec group
            {anomalies.length > 1 ? 's' : ''} priced differently)
          </div>
          <div className="space-y-2">
            {anomalies.map((anom) => (
              <div
                key={anom.specKey}
                className="flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900 border-t border-amber-200/80 pt-2"
              >
                <div>
                  <span className="font-medium">{anom.summary}</span>
                  <span className="text-amber-700 ml-2 font-mono tabular-nums">
                    {anom.prices.map((p) => formatCurrency(p, quote.currency)).join(' vs ')}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => standardizeAnomaly(anom.itemIds, anom.minPrice)}
                    className="px-2.5 py-1 bg-white border border-amber-300 rounded text-amber-900 hover:bg-amber-100 font-medium cursor-pointer whitespace-nowrap"
                  >
                    Set all to {formatCurrency(anom.minPrice, quote.currency)}
                  </button>
                  <button
                    type="button"
                    onClick={() => standardizeAnomaly(anom.itemIds, anom.maxPrice)}
                    className="px-2.5 py-1 bg-white border border-amber-300 rounded text-amber-900 hover:bg-amber-100 font-medium cursor-pointer whitespace-nowrap"
                  >
                    Set all to {formatCurrency(anom.maxPrice, quote.currency)}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB: LINE ITEMS & PRICING */}
      {activeTab === 'items' && (
        <div className="no-print space-y-4">
          {/* Totals KPI Row */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500">Auto-Summed Qty</div>
              <div className="text-xl font-semibold text-slate-900 font-mono tabular-nums mt-1">
                {totals.totalQty}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                {printLayout === 'combined'
                  ? `Single combined offer · ${grouped.length} valve type${grouped.length !== 1 ? 's' : ''}`
                  : `${grouped.length} split offer sheet${grouped.length !== 1 ? 's' : ''}`}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500">Offer Total ({quote.currency})</div>
              <div className="text-xl font-semibold text-slate-900 font-mono tabular-nums mt-1">
                {bidMode === 'technical'
                  ? 'QUOTED'
                  : formatCurrency(totals.totalValue, quote.currency)}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                {totals.pricedRows} of {totals.activeRows} active lines priced
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500">Out of Scope (REGRET)</div>
              <div className="text-xl font-semibold text-slate-900 font-mono tabular-nums mt-1">
                {totals.regretRows}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">Excluded from offer total</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-xs text-slate-500">Anomaly Flags</div>
              <div
                className={`text-xl font-semibold font-mono tabular-nums mt-1 ${
                  anomalies.length > 0 ? 'text-amber-700' : 'text-emerald-700'
                }`}
              >
                {anomalies.length}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                {anomalies.length > 0 ? 'Review identical specs above' : 'All rates consistent'}
              </div>
            </div>
          </div>

          {/* Family Split Toolbar */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 border-b border-slate-200 bg-slate-50/70">
              <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
                <button
                  type="button"
                  onClick={() => setSelectedFamily('ALL')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                    selectedFamily === 'ALL'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  All ({quote.items.length})
                </button>
                {grouped.map((g) => (
                  <button
                    key={g.family}
                    type="button"
                    onClick={() => setSelectedFamily(g.family)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                      selectedFamily === g.family
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    -{FAMILY_META[g.family].suffix} {FAMILY_META[g.family].shortLabel} ({g.items.length})
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter tag, size, MOC..."
                  className="h-8 w-44 px-2.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
                />
                <button
                  type="button"
                  onClick={handleParseDetailsIntoColumns}
                  title="Extract Body, Side Piece, Obturator, Seat, Shaft, and Operation out of Details/Description text into separate columns"
                  className="inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium text-blue-900 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 cursor-pointer whitespace-nowrap"
                >
                  <Layers className="w-3.5 h-3.5" />
                  Parse Details
                </button>
                <button
                  type="button"
                  onClick={handleGenerateAllVtiCodes}
                  title="Generate 31-character VTI Finished Goods codes from the embedded VTI codifier tables"
                  className="inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 cursor-pointer whitespace-nowrap"
                >
                  <Hash className="w-3.5 h-3.5" />
                  Generate VTI Codes
                </button>
                <button
                  type="button"
                  onClick={() => setShowFilters((v) => !v)}
                  className={`inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium border rounded-lg cursor-pointer whitespace-nowrap ${
                    activeFilterCount > 0
                      ? 'text-blue-900 bg-blue-50 border-blue-300'
                      : 'text-slate-700 bg-white border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <Filter className="w-3.5 h-3.5" />
                  Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
                </button>
                <button
                  type="button"
                  onClick={handleRunTypoCleanup}
                  className="inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  Clean Typos
                </button>
                <button
                  type="button"
                  onClick={() => setShowPasteBox((v) => !v)}
                  className="inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                >
                  <ClipboardPaste className="w-3.5 h-3.5" />
                  Paste Rates
                </button>
                {selectedFamily !== 'ALL' && (
                  <button
                    type="button"
                    onClick={() => exportFamilyCsv(quote, selectedFamily, bidMode)}
                    className="inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    CSV
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleAddItem}
                  className="inline-flex items-center gap-1 h-8 px-3 text-xs font-medium text-white bg-blue-800 hover:bg-blue-900 rounded-lg cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Row
                </button>
              </div>
            </div>

            {/* Category Filters Bar */}
            {showFilters && (
              <div className="px-3.5 py-2.5 border-b border-slate-200 bg-slate-50/40 space-y-2">
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
                  {(
                    [
                      ['bodyCover', 'Body'],
                      ['sidePiece', 'Side Piece'],
                      ['trimPrimary', 'Obturator'],
                      ['trimSeat', 'Seat'],
                      ['trimSecondary', 'Shaft'],
                      ['operation', 'Operation'],
                      ['size', 'Size'],
                      ['ratingClass', 'Class'],
                    ] as Array<[keyof typeof specFilters, string]>
                  ).map(([key, label]) => (
                    <div key={key} className="min-w-0">
                      <label className="block text-[10px] font-medium text-slate-500 mb-0.5 truncate">
                        {label}
                      </label>
                      <select
                        aria-label={`Filter by ${label}`}
                        value={specFilters[key]}
                        onChange={(e) =>
                          setSpecFilters((prev) => ({ ...prev, [key]: e.target.value }))
                        }
                        className="w-full h-7 px-1.5 text-[11px] bg-white border border-slate-300 rounded text-slate-800 focus:outline-none focus:border-blue-600"
                      >
                        <option value="ALL">All</option>
                        {filterOptions[key].map((opt) => (
                          <option key={opt} value={opt}>
                            {opt === '__EMPTY__' ? '(Empty / -)' : opt}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                  <span>
                    Showing <strong className="text-slate-900">{visibleItems.length}</strong> of{' '}
                    <strong className="text-slate-900">{quote.items.length}</strong> row(s)
                    {activeFilterCount > 0 || selectedFamily !== 'ALL' || searchQuery.trim()
                      ? ' (filtered)'
                      : ''}
                  </span>
                  <div className="flex items-center gap-2">
                    {(activeFilterCount > 0 || selectedFamily !== 'ALL' || searchQuery.trim()) && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            exportQuotationToXlsx(
                              { ...quote, items: visibleItems },
                              bidMode,
                              'combined'
                            )
                          }
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 cursor-pointer"
                        >
                          <Download className="w-3 h-3" />
                          Export Filtered Excel
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            clearSpecFilters();
                            setSelectedFamily('ALL');
                            setSearchQuery('');
                          }}
                          className="px-2 py-1 text-[11px] font-medium text-blue-800 hover:underline cursor-pointer"
                        >
                          Clear Filters
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            )}

            {showPasteBox && (
              <div className="p-4 border-b border-slate-200 bg-blue-50/40 space-y-2">
                <div className="text-xs font-medium text-slate-800">
                  Paste unit prices copied directly from Excel (one value per line, mapped top-to-bottom onto the {visibleItems.length} visible row(s)). Type <code className="font-mono">REGRET</code> to mark a line out of scope.
                </div>
                <textarea
                  rows={4}
                  value={pasteRatesText}
                  onChange={(e) => setPasteRatesText(e.target.value)}
                  placeholder={'44500\n26950\nREGRET\n12500'}
                  className="w-full p-2.5 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                />
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowPasteBox(false)}
                    className="px-3 py-1 text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handlePasteRates}
                    className="px-3 py-1 text-xs font-medium text-white bg-blue-800 rounded hover:bg-blue-900 cursor-pointer"
                  >
                    Apply Rates
                  </button>
                </div>
              </div>
            )}

            {/* Single-Source Line Item Grid */}
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse min-w-[1820px]">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-medium">
                    <th className="py-2.5 px-2.5 text-center w-10">#</th>
                    <th className="py-2.5 px-2 text-left w-28">Family / Ref</th>
                    <th className="py-2.5 px-2 text-left w-56">Tag / Mat. / VTI Code</th>
                    <th className="py-2.5 px-2 text-left min-w-[200px]">Details / Valve Type</th>
                    <th className="py-2.5 px-2 text-left w-24">Size / Class</th>
                    <th className="py-2.5 px-2 text-left w-28">Body</th>
                    <th className="py-2.5 px-2 text-left w-28">Side Piece</th>
                    <th className="py-2.5 px-2 text-left w-28">Obturator</th>
                    <th className="py-2.5 px-2 text-left w-24">Seat</th>
                    <th className="py-2.5 px-2 text-left w-24">Shaft</th>
                    <th className="py-2.5 px-2 text-left w-28">Operation</th>
                    <th className="py-2.5 px-2 text-right w-16">Qty</th>
                    <th className="py-2.5 px-2 text-right w-32">
                      Unit Price ({quote.currency})
                    </th>
                    <th className="py-2.5 px-2 text-right w-28">
                      Line Total ({quote.currency})
                    </th>
                    <th className="py-2.5 px-2 text-center w-24">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleItems.map((item, idx) => {
                    const meta = FAMILY_META[item.family];
                    const decoded = decodeVtiTag(item.tagNo);
                    const isAnomalous = anomalies.some((a) => a.itemIds.includes(item.id));
                    const histMatches = findHistoricalMatches(
                      item,
                      quote.currency,
                      priceBank,
                      quote.baseRef
                    );
                    const lineTotal =
                      !item.isRegret && item.unitPrice !== null ? item.unitPrice * item.qty : null;

                    return (
                      <tr
                        key={item.id}
                        className={`align-top transition-colors hover:bg-slate-50/80 ${
                          item.isRegret
                            ? 'bg-slate-50 text-slate-400'
                            : isAnomalous
                              ? 'bg-amber-50/60'
                              : ''
                        }`}
                      >
                        <td className="py-2.5 px-2.5 text-center font-mono tabular-nums text-slate-500">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 px-2">
                          <select
                            aria-label="Valve family"
                            value={item.family}
                            onChange={(e) =>
                              updateItem(item.id, { family: e.target.value as ValveFamily })
                            }
                            className="w-full px-1.5 py-1 text-[11px] bg-white border border-slate-200 rounded text-slate-800"
                          >
                            {FAMILY_ORDER.map((f) => (
                              <option key={f} value={f}>
                                -{FAMILY_META[f].suffix} {FAMILY_META[f].shortLabel}
                              </option>
                            ))}
                          </select>
                          <div className="text-[10px] font-mono text-slate-400 mt-0.5 truncate">
                            {printLayout === 'by_family'
                              ? getFamilyQuoteRef(quote.baseRef, quote.revisionNo, item.family)
                              : quote.revisionNo > 0
                                ? `${quote.baseRef} Rev ${quote.revisionNo}`
                                : quote.baseRef}
                          </div>
                        </td>
                        <td className="py-2.5 px-2 space-y-1">
                          <div className="flex items-center gap-1">
                            <span className="w-7 shrink-0 text-[9px] font-semibold text-slate-500">
                              TAG
                            </span>
                            <input
                              value={item.tagNo}
                              onChange={(e) => updateItem(item.id, { tagNo: e.target.value })}
                              placeholder="Customer tag"
                              aria-label="Customer Tag No."
                              className="w-full px-1.5 py-0.5 font-mono text-[10.5px] bg-white border border-slate-200 rounded text-slate-900 focus:border-blue-600 focus:outline-none"
                            />
                          </div>
                          <div className="flex items-center gap-1">
                            <span className="w-7 shrink-0 text-[9px] font-semibold text-slate-500">
                              MAT
                            </span>
                            <input
                              value={item.materialCode || ''}
                              onChange={(e) =>
                                updateItem(item.id, { materialCode: e.target.value })
                              }
                              placeholder="Material code"
                              aria-label="Customer Material Code"
                              className="w-full px-1.5 py-0.5 font-mono text-[10.5px] bg-white border border-slate-200 rounded text-slate-900 focus:border-blue-600 focus:outline-none"
                            />
                          </div>
                          <div className="flex items-center gap-1">
                            <span className="w-7 shrink-0 text-[9px] font-semibold text-blue-700">
                              VTI
                            </span>
                            <input
                              value={item.vtiCode || ''}
                              onChange={(e) => updateItem(item.id, { vtiCode: e.target.value })}
                              placeholder="F... (31-char)"
                              aria-label="VTI Item Code"
                              className="w-full px-1.5 py-0.5 font-mono text-[9.5px] bg-blue-50/40 border border-blue-200 rounded text-blue-950 focus:border-blue-600 focus:outline-none"
                            />
                          </div>
                          <div className="flex items-center justify-between gap-1 pt-0.5">
                            <button
                              type="button"
                              onClick={() => {
                                setSegmentOverrides({});
                                setInspectItemId(item.id);
                              }}
                              className={`text-[9.5px] font-medium hover:underline cursor-pointer ${
                                item.vtiCodeStatus === 'OK'
                                  ? 'text-emerald-700'
                                  : item.vtiCodeStatus === 'NEW CODE REQUIRED'
                                    ? 'text-red-700'
                                    : 'text-amber-700'
                              }`}
                            >
                              {item.vtiCodeStatus === 'OK'
                                ? 'OK · Decode'
                                : item.vtiCodeStatus === 'NEW CODE REQUIRED'
                                  ? 'New Code · Inspect'
                                  : item.vtiCodeStatus === 'REVIEW REQUIRED'
                                    ? 'Review · Inspect'
                                    : 'Inspect VTI Code'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRegenerateSingleCode(item)}
                              title="Regenerate VTI code from current row specs"
                              className="p-0.5 text-slate-400 hover:text-blue-700 cursor-pointer"
                            >
                              <RefreshCw className="w-3 h-3" />
                            </button>
                          </div>
                          {decoded && (
                            <div className="text-[10px] text-slate-500 leading-tight">
                              {decoded}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-2 space-y-1">
                          <input
                            value={item.valveType}
                            onChange={(e) => updateItem(item.id, { valveType: e.target.value })}
                            className="w-full px-1.5 py-1 text-[11px] font-medium bg-white border border-slate-200 rounded text-slate-900 focus:border-blue-600 focus:outline-none"
                          />
                          {(item.location || item.waterLevelMm) && (
                            <div className="text-[10px] text-slate-500 leading-snug">
                              {item.location ? `Loc: ${item.location}` : ''}
                              {item.waterLevelMm
                                ? ` · WL ${item.waterLevelMm}mm / Plat ${item.platformLevelMm || '-'}mm`
                                : ''}
                            </div>
                          )}
                          {item.additionalRequirement && (
                            <div className="text-[10px] text-slate-500 leading-snug">
                              {item.additionalRequirement}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-2 space-y-1">
                          <input
                            value={item.size}
                            onChange={(e) => updateItem(item.id, { size: e.target.value })}
                            className="w-full px-1.5 py-1 font-mono text-[11px] bg-white border border-slate-200 rounded text-slate-900"
                          />
                          <input
                            value={item.ratingClass}
                            onChange={(e) => updateItem(item.id, { ratingClass: e.target.value })}
                            className="w-full px-1.5 py-1 font-mono text-[11px] bg-white border border-slate-200 rounded text-slate-600"
                          />
                        </td>
                        <td className="py-2.5 px-2">
                          <input
                            value={item.bodyCover}
                            onChange={(e) => updateItem(item.id, { bodyCover: e.target.value })}
                            placeholder="Body"
                            aria-label="Body material"
                            className="w-full px-1.5 py-1 text-[11px] bg-white border border-slate-200 rounded text-slate-900 focus:border-blue-600 focus:outline-none"
                          />
                        </td>
                        <td className="py-2.5 px-2">
                          <input
                            value={item.sidePiece || ''}
                            onChange={(e) => updateItem(item.id, { sidePiece: e.target.value })}
                            placeholder="Side piece"
                            aria-label="Side piece material"
                            className="w-full px-1.5 py-1 text-[11px] bg-white border border-slate-200 rounded text-slate-900 focus:border-blue-600 focus:outline-none"
                          />
                        </td>
                        <td className="py-2.5 px-2">
                          <input
                            value={item.trimPrimary}
                            onChange={(e) => updateItem(item.id, { trimPrimary: e.target.value })}
                            placeholder={meta.trimPrimaryLabel}
                            aria-label="Obturator material"
                            className="w-full px-1.5 py-1 text-[11px] bg-white border border-slate-200 rounded text-slate-900 focus:border-blue-600 focus:outline-none"
                          />
                        </td>
                        <td className="py-2.5 px-2">
                          <input
                            value={item.trimSeat}
                            onChange={(e) => updateItem(item.id, { trimSeat: e.target.value })}
                            placeholder="Seat"
                            aria-label="Seat material"
                            className="w-full px-1.5 py-1 text-[11px] bg-white border border-slate-200 rounded text-slate-900 focus:border-blue-600 focus:outline-none"
                          />
                        </td>
                        <td className="py-2.5 px-2">
                          <input
                            value={item.family === 'PLUG' ? '' : item.trimSecondary}
                            disabled={item.family === 'PLUG'}
                            onChange={(e) => updateItem(item.id, { trimSecondary: e.target.value })}
                            placeholder={item.family === 'PLUG' ? '-' : 'Shaft'}
                            aria-label="Shaft or stem material"
                            className="w-full px-1.5 py-1 text-[11px] bg-white disabled:bg-slate-100 border border-slate-200 rounded text-slate-900 focus:border-blue-600 focus:outline-none"
                          />
                        </td>
                        <td className="py-2.5 px-2">
                          <input
                            value={item.operation}
                            onChange={(e) => updateItem(item.id, { operation: e.target.value })}
                            placeholder="Operation"
                            aria-label="Operation type"
                            className="w-full px-1.5 py-1 text-[11px] bg-white border border-slate-200 rounded text-slate-900 focus:border-blue-600 focus:outline-none"
                          />
                        </td>
                        <td className="py-2.5 px-2 text-right">
                          <input
                            type="number"
                            min={1}
                            value={item.qty}
                            onChange={(e) =>
                              updateItem(item.id, { qty: Math.max(1, Number(e.target.value) || 1) })
                            }
                            className="w-14 px-1.5 py-1 text-right font-mono tabular-nums text-[11px] bg-white border border-slate-200 rounded text-slate-900"
                          />
                        </td>
                        <td className="py-2.5 px-2 text-right">
                          {item.isRegret ? (
                            <div className="text-[11px] font-semibold text-slate-500 py-1">
                              REGRET
                            </div>
                          ) : bidMode === 'technical' ? (
                            <div className="text-[11px] font-medium text-blue-800 py-1">
                              QUOTED
                            </div>
                          ) : (
                            <div className="space-y-1">
                              <input
                                type="number"
                                min={0}
                                step="any"
                                value={item.unitPrice ?? ''}
                                placeholder="Enter rate"
                                onChange={(e) =>
                                  updateItem(item.id, {
                                    unitPrice:
                                      e.target.value === '' ? null : Math.max(0, Number(e.target.value)),
                                  })
                                }
                                className={`w-full px-1.5 py-1 text-right font-mono tabular-nums text-[11px] bg-white border rounded text-slate-900 focus:outline-none focus:border-blue-600 ${
                                  isAnomalous ? 'border-amber-500' : 'border-slate-200'
                                }`}
                              />
                              <div className="flex items-center justify-end gap-1.5">
                                {item.unitPrice !== null && item.unitPrice > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => applyRateToMatchingSpec(item)}
                                    title="Apply this rate to all identical specs in this quote"
                                    className="text-[10px] text-blue-700 hover:underline cursor-pointer"
                                  >
                                    Apply matching
                                  </button>
                                )}
                                {histMatches.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateItem(item.id, { unitPrice: histMatches[0].unitPrice })
                                    }
                                    title={`From ${histMatches[0].sourceRef} (${histMatches[0].customerCompany})`}
                                    className="inline-flex items-center gap-0.5 text-[10px] text-emerald-700 hover:underline cursor-pointer"
                                  >
                                    <Sparkles className="w-2.5 h-2.5" />
                                    Use {formatCurrency(histMatches[0].unitPrice, quote.currency)}
                                  </button>
                                )}
                              </div>
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {item.isRegret
                            ? 'REGRET'
                            : bidMode === 'technical'
                              ? 'QUOTED'
                              : lineTotal !== null
                                ? formatCurrency(lineTotal, quote.currency)
                                : '-'}
                        </td>
                        <td className="py-2.5 px-2 text-center">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                updateItem(item.id, {
                                  isRegret: !item.isRegret,
                                  unitPrice: !item.isRegret ? null : item.unitPrice,
                                })
                              }
                              className="px-1.5 py-0.5 text-[10px] border border-slate-300 rounded text-slate-600 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                            >
                              {item.isRegret ? 'Quote' : 'Regret'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteItem(item.id)}
                              aria-label="Delete line item"
                              className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-slate-300 bg-slate-50 font-semibold text-slate-900">
                    <td colSpan={11} className="py-3 px-3 text-right text-xs">
                      Visible Total Qty
                    </td>
                    <td className="py-3 px-2 text-right font-mono tabular-nums">
                      {visibleTotals.totalQty}
                    </td>
                    <td className="py-3 px-2 text-right text-xs">
                      Total ({quote.currency})
                    </td>
                    <td className="py-3 px-2 text-right font-mono tabular-nums">
                      {bidMode === 'technical'
                        ? 'QUOTED'
                        : formatCurrency(visibleTotals.totalValue, quote.currency)}
                    </td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB: COMPLIANCE & DEVIATIONS */}
      {activeTab === 'compliance' && (
        <div className="no-print">
          <CompliancePanel
            quote={quote}
            llmConfig={settings.llmConfig}
            onUpdate={onUpdate}
          />
        </div>
      )}

      {/* TAB: CUSTOMER & COMMERCIAL TERMS */}
      {activeTab === 'terms' && (
        <div className="no-print space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
              <h3 className="text-sm font-semibold text-slate-900 border-b border-slate-200 pb-2.5">
                Customer &amp; Enquiry Details
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="sm:col-span-2">
                  <label className="block text-slate-600 mb-1">Company Name</label>
                  <input
                    value={quote.customerCompany}
                    onChange={(e) => onUpdate({ ...quote, customerCompany: e.target.value })}
                    className="w-full h-9 px-2.5 border border-slate-300 rounded-lg text-slate-900"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-slate-600 mb-1">Address</label>
                  <input
                    value={quote.customerAddress}
                    onChange={(e) => onUpdate({ ...quote, customerAddress: e.target.value })}
                    className="w-full h-9 px-2.5 border border-slate-300 rounded-lg text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Kind Attention</label>
                  <input
                    value={quote.contactName}
                    onChange={(e) => onUpdate({ ...quote, contactName: e.target.value })}
                    className="w-full h-9 px-2.5 border border-slate-300 rounded-lg text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Phone</label>
                  <input
                    value={quote.contactPhone}
                    onChange={(e) => onUpdate({ ...quote, contactPhone: e.target.value })}
                    className="w-full h-9 px-2.5 border border-slate-300 rounded-lg text-slate-900"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-slate-600 mb-1">Email</label>
                  <input
                    value={quote.contactEmail}
                    onChange={(e) => onUpdate({ ...quote, contactEmail: e.target.value })}
                    className="w-full h-9 px-2.5 border border-slate-300 rounded-lg text-slate-900"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-slate-600 mb-1">Enquiry Reference</label>
                  <input
                    value={quote.enquiryRef}
                    onChange={(e) => onUpdate({ ...quote, enquiryRef: e.target.value })}
                    className="w-full h-9 px-2.5 border border-slate-300 rounded-lg text-slate-900"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-slate-600 mb-1">Project Name</label>
                  <input
                    value={quote.projectName}
                    onChange={(e) => onUpdate({ ...quote, projectName: e.target.value })}
                    className="w-full h-9 px-2.5 border border-slate-300 rounded-lg text-slate-900"
                  />
                </div>
              </div>
            </section>

            <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
              <h3 className="text-sm font-semibold text-slate-900 border-b border-slate-200 pb-2.5">
                VTI Entity, Signatory &amp; Commercial Terms
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block text-slate-600 mb-1">Issuing Entity</label>
                  <select
                    value={quote.entityId}
                    onChange={(e) => onUpdate({ ...quote, entityId: e.target.value })}
                    className="w-full h-9 px-2.5 border border-slate-300 rounded-lg bg-white text-slate-900"
                  >
                    {settings.entities.map((ent) => (
                      <option key={ent.id} value={ent.id}>
                        {ent.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Signatory</label>
                  <select
                    value={quote.signatoryId}
                    onChange={(e) => onUpdate({ ...quote, signatoryId: e.target.value })}
                    className="w-full h-9 px-2.5 border border-slate-300 rounded-lg bg-white text-slate-900"
                  >
                    {settings.signatories.map((sig) => (
                      <option key={sig.id} value={sig.id}>
                        {sig.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Price Basis</label>
                  <input
                    value={quote.terms.priceBasis}
                    onChange={(e) =>
                      onUpdate({
                        ...quote,
                        terms: { ...quote.terms, priceBasis: e.target.value },
                      })
                    }
                    className="w-full h-9 px-2.5 border border-slate-300 rounded-lg text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Payment Terms</label>
                  <input
                    value={quote.terms.paymentTerms}
                    onChange={(e) =>
                      onUpdate({
                        ...quote,
                        terms: { ...quote.terms, paymentTerms: e.target.value },
                      })
                    }
                    className="w-full h-9 px-2.5 border border-slate-300 rounded-lg text-slate-900"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-slate-600 mb-1">Delivery</label>
                  <input
                    value={quote.terms.delivery}
                    onChange={(e) =>
                      onUpdate({
                        ...quote,
                        terms: { ...quote.terms, delivery: e.target.value },
                      })
                    }
                    className="w-full h-9 px-2.5 border border-slate-300 rounded-lg text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Taxes</label>
                  <input
                    value={quote.terms.taxes}
                    onChange={(e) =>
                      onUpdate({
                        ...quote,
                        terms: { ...quote.terms, taxes: e.target.value },
                      })
                    }
                    className="w-full h-9 px-2.5 border border-slate-300 rounded-lg text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Guarantee</label>
                  <input
                    value={quote.terms.guarantee}
                    onChange={(e) =>
                      onUpdate({
                        ...quote,
                        terms: { ...quote.terms, guarantee: e.target.value },
                      })
                    }
                    className="w-full h-9 px-2.5 border border-slate-300 rounded-lg text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Freight Charges</label>
                  <input
                    value={quote.terms.freightCharges}
                    onChange={(e) =>
                      onUpdate({
                        ...quote,
                        terms: { ...quote.terms, freightCharges: e.target.value },
                      })
                    }
                    className="w-full h-9 px-2.5 border border-slate-300 rounded-lg text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Quote Validity</label>
                  <input
                    value={quote.terms.quoteValidity}
                    onChange={(e) =>
                      onUpdate({
                        ...quote,
                        terms: { ...quote.terms, quoteValidity: e.target.value },
                      })
                    }
                    className="w-full h-9 px-2.5 border border-slate-300 rounded-lg text-slate-900"
                  />
                </div>
              </div>
            </section>
          </div>

          {/* Revision History & Danger Zone */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="bg-white border border-slate-200 rounded-lg p-5">
              <div className="flex items-center gap-2 border-b border-slate-200 pb-2.5 mb-3">
                <History className="w-4 h-4 text-slate-500" />
                <h3 className="text-sm font-semibold text-slate-900">Revision Log</h3>
              </div>
              <ul className="divide-y divide-slate-100 text-xs">
                {quote.revisionHistory.map((rev) => (
                  <li key={rev.revisionNo} className="py-2.5 flex items-center justify-between gap-3">
                    <div>
                      <div className="font-medium text-slate-900 font-mono">{rev.quoteRef}</div>
                      <div className="text-slate-500 mt-0.5">{rev.note}</div>
                    </div>
                    <div className="text-right font-mono tabular-nums text-slate-600 shrink-0">
                      <div>{rev.date}</div>
                      {rev.totalValue > 0 && (
                        <div>{formatCurrency(rev.totalValue, quote.currency)}</div>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </section>

            <section className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between gap-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Manage Quotation</h3>
                <p className="text-xs text-slate-500 mt-1">
                  All changes save automatically in your browser workspace. Create a revision snapshot before sending updated prices or Annex-1 changes.
                </p>
              </div>
              <div className="flex items-center justify-end gap-2">
                {confirmDelete ? (
                  <>
                    <span className="text-xs text-red-700 mr-2">Delete permanently?</span>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete(quote.id)}
                      className="px-3 py-1.5 text-xs font-medium text-white bg-red-600 rounded-lg hover:bg-red-700 cursor-pointer"
                    >
                      Confirm Delete
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="px-3 py-1.5 text-xs font-medium text-red-700 border border-red-200 rounded-lg hover:bg-red-50 cursor-pointer"
                  >
                    Delete Quotation
                  </button>
                )}
              </div>
            </section>
          </div>
        </div>
      )}

      {/* PRINTABLE PREVIEW (also used directly during window.print()) */}
      <div className={activeTab === 'preview' ? 'block' : 'print-only'}>
        {missingCustomerFields.length > 0 && (
          <div className="no-print mb-3 flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-lg border border-amber-200 bg-amber-50 text-xs text-amber-900">
            <div>
              <span className="font-semibold">Unfilled customer details:</span>{' '}
              {missingCustomerFields.join(', ')}.
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('terms')}
              className="px-2.5 py-1 bg-white border border-amber-300 rounded font-medium text-amber-900 hover:bg-amber-100 cursor-pointer whitespace-nowrap"
            >
              Fill Customer Details
            </button>
          </div>
        )}

        <div className="no-print flex flex-wrap items-center justify-between gap-3 mb-4 bg-white border border-slate-200 rounded-lg p-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => {
                  setPrintLayout('combined');
                  setSelectedFamily('ALL');
                }}
                className={`px-2.5 py-1 text-xs font-medium rounded cursor-pointer whitespace-nowrap ${
                  printLayout === 'combined'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600'
                }`}
              >
                Single Combined Quotation (All Items)
              </button>
              {grouped.length > 1 && (
                <button
                  type="button"
                  onClick={() => setPrintLayout('by_family')}
                  className={`px-2.5 py-1 text-xs font-medium rounded cursor-pointer whitespace-nowrap ${
                    printLayout === 'by_family'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600'
                  }`}
                >
                  Split by Family
                </button>
              )}
            </div>

            {printLayout === 'by_family' && (
              <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setSelectedFamily('ALL')}
                  className={`px-2.5 py-1 text-xs font-medium rounded cursor-pointer ${
                    selectedFamily === 'ALL' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  All Families
                </button>
                {grouped.map((g) => (
                  <button
                    key={g.family}
                    type="button"
                    onClick={() => setSelectedFamily(g.family)}
                    className={`px-2.5 py-1 text-xs font-medium rounded cursor-pointer ${
                      selectedFamily === g.family
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600'
                    }`}
                  >
                    -{FAMILY_META[g.family].suffix} {FAMILY_META[g.family].shortLabel}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="text-xs text-slate-500">
            A4 Landscape · {printLayout === 'combined' ? 'All items in one offer sheet' : 'One sheet per valve family'}
          </div>
        </div>

        <PrintableQuotation
          quote={quote}
          entity={entity}
          signatory={signatory}
          mode={bidMode}
          selectedFamily={selectedFamily}
          layoutMode={printLayout}
        />
      </div>

      {/* VTI Codifier Inspector / Conflict Resolver Modal */}
      {(() => {
        const target = inspectItemId
          ? quote.items.find((i) => i.id === inspectItemId)
          : undefined;
        if (!target) return null;
        const result =
          Object.keys(segmentOverrides).length > 0
            ? buildCodeWithOverrides(target, segmentOverrides)
            : generateVtiCode(target);
        const decodedManual =
          target.vtiCode && target.vtiCode !== result.code
            ? decodeVtiCode(target.vtiCode)
            : null;
        return (
          <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
            <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden">
              <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-200 bg-slate-50">
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-slate-900">
                    VTI Item Codifier (Finished Goods · Prefix F · 31 chars)
                  </h3>
                  <div className="text-xs text-slate-600 truncate">
                    Tag: {target.tagNo || '-'}
                    {target.materialCode ? ` · Mat: ${target.materialCode}` : ''} ·{' '}
                    {target.valveType}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setInspectItemId(null)}
                  className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-200/70 cursor-pointer"
                  aria-label="Close codifier inspector"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 overflow-y-auto space-y-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-lg border border-slate-200 bg-slate-50">
                  <div>
                    <div className="text-[10px] font-medium text-slate-500 uppercase tracking-wide">
                      Generated VTI Code
                    </div>
                    <div className="font-mono text-sm font-semibold text-blue-950 mt-0.5 break-all">
                      {result.code || '<Incomplete — resolve highlighted rows below>'}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Length: {result.actualLength} / {result.expectedLength} · Status:{' '}
                      <strong
                        className={
                          result.status === 'OK'
                            ? 'text-emerald-700'
                            : result.status === 'NEW CODE REQUIRED'
                              ? 'text-red-700'
                              : 'text-amber-700'
                        }
                      >
                        {result.status}
                      </strong>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={!result.code}
                    onClick={() => {
                      updateItem(target.id, {
                        vtiCode: result.code,
                        vtiCodeStatus: result.status,
                        vtiCodeNotes: result.notes.join(' | '),
                      });
                      setInspectItemId(null);
                      showToast(`Saved VTI code ${result.code} to row.`);
                    }}
                    className="px-3.5 py-2 text-xs font-medium text-white bg-blue-800 hover:bg-blue-900 disabled:bg-slate-300 rounded-lg cursor-pointer whitespace-nowrap"
                  >
                    Apply Code to Item
                  </button>
                </div>

                {result.notes.length > 0 && (
                  <div className="p-3 rounded-lg border border-amber-200 bg-amber-50 text-amber-900 space-y-1">
                    {result.notes.map((n, i) => (
                      <div key={i}>{n}</div>
                    ))}
                  </div>
                )}

                {result.segments.length > 0 && (
                  <div className="border border-slate-200 rounded-lg overflow-hidden">
                    <table className="w-full text-[11px] border-collapse">
                      <thead>
                        <tr className="bg-slate-100 text-slate-700">
                          <th className="p-2 text-left font-medium">Attribute</th>
                          <th className="p-2 text-left font-medium">Input Value</th>
                          <th className="p-2 text-left font-medium">Matched VTI Entry</th>
                          <th className="p-2 text-left font-medium w-28">Code</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        <tr className="bg-blue-50/40">
                          <td className="p-2 font-semibold text-blue-900">Category Prefix</td>
                          <td className="p-2 text-slate-600">Finished Goods (FG)</td>
                          <td className="p-2 text-blue-900 font-medium">
                            F (1 char prefix — next 3 chars are Valve Type)
                          </td>
                          <td className="p-2 font-mono font-bold text-blue-900">F</td>
                        </tr>
                        {result.segments.map((seg) => (
                          <tr
                            key={seg.key}
                            className={
                              seg.source === 'unmapped'
                                ? 'bg-red-50/70'
                                : seg.source === 'conflict'
                                  ? 'bg-amber-50/80'
                                  : ''
                            }
                          >
                            <td className="p-2 font-medium text-slate-800">{seg.label}</td>
                            <td className="p-2 text-slate-600">{seg.inputValue}</td>
                            <td className="p-2 text-slate-800">
                              {seg.matchedEntry || '-'}
                              {seg.source === 'na_missing' && (
                                <span className="ml-1.5 text-[10px] text-amber-700">
                                  (defaulted NA)
                                </span>
                              )}
                              {seg.source === 'conflict' && seg.conflictCodes && (
                                <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                  <span className="text-[10px] text-amber-800">
                                    Pick exact code:
                                  </span>
                                  {seg.conflictCodes.map((c) => (
                                    <button
                                      key={c}
                                      type="button"
                                      onClick={() =>
                                        setSegmentOverrides((prev) => ({
                                          ...prev,
                                          [seg.key]: c,
                                        }))
                                      }
                                      className="px-2 py-0.5 font-mono text-[10px] bg-white border border-amber-400 rounded hover:bg-amber-100 cursor-pointer"
                                    >
                                      Use {c}
                                    </button>
                                  ))}
                                </div>
                              )}
                              {seg.source === 'unmapped' &&
                                seg.suggestions &&
                                seg.suggestions.length > 0 && (
                                  <div className="flex flex-wrap gap-1 mt-1">
                                    {seg.suggestions.map((s) => {
                                      const code = s.split('=')[0];
                                      return (
                                        <button
                                          key={s}
                                          type="button"
                                          onClick={() =>
                                            setSegmentOverrides((prev) => ({
                                              ...prev,
                                              [seg.key]: code,
                                            }))
                                          }
                                          className="px-1.5 py-0.5 text-[10px] bg-white border border-red-300 rounded hover:bg-red-100 text-red-900 cursor-pointer"
                                        >
                                          {s}
                                        </button>
                                      );
                                    })}
                                  </div>
                                )}
                            </td>
                            <td className="p-2 font-mono font-semibold text-blue-900">
                              {seg.code || '?'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {decodedManual && (
                  <div className="p-3 rounded-lg border border-blue-200 bg-blue-50/50 space-y-1">
                    <div className="font-semibold text-blue-900">
                      Decoded Saved Code: <span className="font-mono">{decodedManual.rawCode}</span>{' '}
                      ({decodedManual.actualLength}/{decodedManual.expectedLength})
                    </div>
                    {decodedManual.warnings.length > 0 && (
                      <div className="text-amber-800">{decodedManual.warnings.join(' · ')}</div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
