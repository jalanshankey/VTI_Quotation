import { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Database,
  FilePlus2,
  FileText,
  FileUp,
  LayoutDashboard,
  Menu,
  Search,
  X,
} from 'lucide-react';
import { QuotationRecord, QuoteStatus, WorkspaceSettings } from './types/vti';
import { DEFAULT_WORKSPACE_SETTINGS } from './data/vtiDefaults';
import { SAMPLE_QUOTATIONS } from './data/sampleQuotations';
import {
  buildPriceBank,
  formatCurrency,
  generateId,
  getQuoteTotals,
} from './utils/quoteHelpers';
import { DashboardView } from './components/DashboardView';
import { RfqIntakeView } from './components/RfqIntakeView';
import { QuotationWorkspace } from './components/QuotationWorkspace';
import { PriceBankView } from './components/PriceBankView';
import { CompanySettingsView } from './components/CompanySettingsView';
import { ExistingQuoteImportView } from './components/ExistingQuoteImportView';

type AppRoute =
  | 'dashboard'
  | 'intake'
  | 'import-quote'
  | 'quotations'
  | 'price-bank'
  | 'settings'
  | 'editor';

const STORAGE_QUOTES_KEY = 'vti_studio_quotes_v1';
const STORAGE_SETTINGS_KEY = 'vti_studio_settings_v1';

const STATUS_LABELS: Record<QuoteStatus, string> = {
  draft: 'Draft',
  technical_submitted: 'Technical Submitted',
  priced: 'Priced',
  sent: 'Sent',
};

const STATUS_TEXT_CLASS: Record<QuoteStatus, string> = {
  draft: 'text-slate-600',
  technical_submitted: 'text-blue-700',
  priced: 'text-emerald-700',
  sent: 'text-teal-700',
};

function loadInitialQuotes(): QuotationRecord[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_QUOTES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as QuotationRecord[];
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // Fallback to initial samples
  }
  return SAMPLE_QUOTATIONS;
}

function loadInitialSettings(): WorkspaceSettings {
  try {
    const raw = window.localStorage.getItem(STORAGE_SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as WorkspaceSettings;
      if (parsed && Array.isArray(parsed.entities) && parsed.entities.length > 0) {
        return parsed;
      }
    }
  } catch {
    // Fallback to defaults
  }
  return DEFAULT_WORKSPACE_SETTINGS;
}

export default function App() {
  const [quotations, setQuotations] = useState<QuotationRecord[]>(loadInitialQuotes);
  const [settings, setSettings] = useState<WorkspaceSettings>(loadInitialSettings);
  const [route, setRoute] = useState<AppRoute>('dashboard');
  const [activeQuoteId, setActiveQuoteId] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [listSearch, setListSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<QuoteStatus | 'all'>('all');

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_QUOTES_KEY, JSON.stringify(quotations));
    } catch {
      // Ignore storage quota errors silently
    }
  }, [quotations]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage quota errors silently
    }
  }, [settings]);

  const priceBank = useMemo(() => buildPriceBank(quotations), [quotations]);

  const activeQuote = useMemo(
    () => quotations.find((q) => q.id === activeQuoteId) || null,
    [quotations, activeQuoteId]
  );

  const filteredQuotes = useMemo(() => {
    const q = listSearch.trim().toLowerCase();
    return quotations.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (!q) return true;
      return (
        (item.baseRef || '').toLowerCase().includes(q) ||
        (item.customerCompany || '').toLowerCase().includes(q) ||
        (item.projectName || '').toLowerCase().includes(q) ||
        (item.enquiryRef || '').toLowerCase().includes(q)
      );
    });
  }, [quotations, listSearch, statusFilter]);

  const openQuote = (id: string) => {
    setActiveQuoteId(id);
    setRoute('editor');
    setMobileMenuOpen(false);
  };

  const handleQuotationCreated = (quote: QuotationRecord) => {
    setQuotations((prev) => [quote, ...prev]);
    if (quote.baseRef.startsWith('VTIQB')) {
      const num = parseInt(quote.baseRef.replace(/\D+/g, ''), 10);
      if (!Number.isNaN(num) && num >= settings.nextSequenceNumber) {
        setSettings((prev) => ({ ...prev, nextSequenceNumber: num + 1 }));
      }
    }
    setActiveQuoteId(quote.id);
    setRoute('editor');
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleAddImportedQuote = (quote: QuotationRecord) => {
    setQuotations((prev) => [quote, ...prev]);
    if (quote.baseRef.startsWith('VTIQB')) {
      const num = parseInt(quote.baseRef.replace(/\D+/g, ''), 10);
      if (!Number.isNaN(num) && num >= settings.nextSequenceNumber) {
        setSettings((prev) => ({ ...prev, nextSequenceNumber: num + 1 }));
      }
    }
  };

  const handleUpdateQuote = (next: QuotationRecord) => {
    setQuotations((prev) => prev.map((q) => (q.id === next.id ? next : q)));
  };

  const handleCreateRevision = (source: QuotationRecord) => {
    const nextRev = source.revisionNo + 1;
    const today = new Date().toISOString().slice(0, 10);
    const totals = getQuoteTotals(source.items);
    const revised: QuotationRecord = {
      ...source,
      id: generateId('quote'),
      revisionNo: nextRev,
      previousOfferRef: `${source.baseRef}${source.revisionNo > 0 ? ` Rev ${source.revisionNo}` : ''}`,
      revisionReason: `Created revision ${nextRev} from ${source.baseRef}${source.revisionNo > 0 ? ` Rev ${source.revisionNo}` : ''}`,
      quoteDate: today,
      status: 'draft',
      isSampleTemplate: false,
      sampleLabel: undefined,
      revisionHistory: [
        ...source.revisionHistory,
        {
          revisionNo: nextRev,
          date: today,
          quoteRef: `${source.baseRef} Rev ${nextRev}`,
          note: 'Revision created in VTI Quotation Studio',
          totalValue: totals.totalValue,
        },
      ],
      updatedAt: new Date().toISOString(),
    };
    setQuotations((prev) => [revised, ...prev]);
    setActiveQuoteId(revised.id);
    setRoute('editor');
  };

  const handleDeleteQuote = (id: string) => {
    setQuotations((prev) => prev.filter((q) => q.id !== id));
    setActiveQuoteId(null);
    setRoute('quotations');
  };

  const handleRestoreSamples = () => {
    const existingIds = new Set(quotations.map((q) => q.id));
    const missing = SAMPLE_QUOTATIONS.filter((s) => !existingIds.has(s.id));
    if (missing.length > 0) {
      setQuotations((prev) => [...prev, ...missing]);
    }
  };

  const navigate = (nextRoute: AppRoute) => {
    setRoute(nextRoute);
    setMobileMenuOpen(false);
  };

  const breadcrumb =
    route === 'dashboard'
      ? 'Workspace / Dashboard'
      : route === 'intake'
        ? 'Workspace / New RFQ Intake'
        : route === 'import-quote'
          ? 'Workspace / Upload Existing Quotation'
          : route === 'quotations'
            ? 'Workspace / Quotations'
            : route === 'price-bank'
              ? 'Workspace / Price Bank'
              : route === 'settings'
                ? 'Workspace / Profiles & Defaults'
                : `Quotations / ${activeQuote?.baseRef || 'Offer'}`;

  const navItems: Array<{ id: AppRoute; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'intake', label: 'New RFQ', icon: FilePlus2 },
    { id: 'import-quote', label: 'Upload Quote', icon: FileUp },
    { id: 'quotations', label: 'Quotations', icon: FileText },
    { id: 'price-bank', label: 'Price Bank', icon: Database },
    { id: 'settings', label: 'Profiles & Defaults', icon: Building2 },
  ];

  return (
    <div className="min-h-screen flex bg-slate-100 text-slate-900">
      {/* Desktop Sidebar — Deep VTI Navy */}
      <aside className="no-print hidden lg:flex lg:flex-col w-60 shrink-0 bg-[#0b1a36] text-slate-200 border-r border-[#162a52] sticky top-0 h-screen">
        <div className="h-16 px-4 flex items-center border-b border-white/10 shrink-0">
          <img
            src="/assets/aistudio/logo_png_6e333f83.jpeg"
            alt="VTI Group - Valve-Tech Industries"
            className="h-9 w-auto max-w-full object-contain mix-blend-lighten select-none"
          />
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active =
              route === item.id || (route === 'editor' && item.id === 'quotations');
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-blue-600/25 text-white ring-1 ring-inset ring-blue-400/30'
                    : 'text-slate-300 hover:bg-white/8 hover:text-white'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${active ? 'text-blue-300' : 'text-slate-400'}`}
                />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 text-xs text-slate-400">
          <div className="font-semibold text-white">Valve-Tech Industries</div>
          <div className="mt-0.5 text-slate-400">India · UAE</div>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 max-w-[80vw] bg-[#0b1a36] text-slate-200 h-full border-r border-[#162a52] flex flex-col">
            <div className="h-14 px-4 flex items-center justify-between border-b border-white/10">
              <img
                src="/assets/aistudio/logo_png_6e333f83.jpeg"
                alt="VTI Group - Valve-Tech Industries"
                className="h-8 w-auto max-w-[180px] object-contain mix-blend-lighten select-none"
              />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-slate-300 hover:text-white cursor-pointer"
                aria-label="Close menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="p-3 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active =
                  route === item.id || (route === 'editor' && item.id === 'quotations');
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.id)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium rounded-lg cursor-pointer ${
                      active
                        ? 'bg-blue-600/25 text-white ring-1 ring-inset ring-blue-400/30'
                        : 'text-slate-300 hover:bg-white/8 hover:text-white'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${active ? 'text-blue-300' : 'text-slate-400'}`}
                    />
                    {item.label}
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="no-print h-16 px-4 sm:px-6 lg:px-8 bg-white border-b border-slate-200 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm font-medium text-slate-600 truncate">
              {breadcrumb}
            </div>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => navigate('intake')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1e3a8a] hover:bg-[#172554] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 shadow-sm"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              New RFQ
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {/* DASHBOARD */}
          {route === 'dashboard' && (
            <DashboardView
              quotations={quotations}
              priceBank={priceBank}
              onOpenQuote={openQuote}
              onNavigateIntake={() => navigate('intake')}
              onNavigateQuotations={() => navigate('quotations')}
              onNavigatePriceBank={() => navigate('price-bank')}
            />
          )}

          {/* NEW RFQ INTAKE */}
          {route === 'intake' && (
            <RfqIntakeView
              settings={settings}
              onQuotationCreated={handleQuotationCreated}
              onCancel={() => navigate('dashboard')}
            />
          )}

          {/* UPLOAD EXISTING QUOTATION */}
          {route === 'import-quote' && (
            <ExistingQuoteImportView
              settings={settings}
              onAddQuotation={handleAddImportedQuote}
              onOpenQuotation={openQuote}
              onCancel={() => navigate('quotations')}
            />
          )}

          {/* QUOTATIONS LIST */}
          {route === 'quotations' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4">
                <div>
                  <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
                    All Quotations
                  </h1>
                  <p className="text-sm text-slate-600 mt-1">
                    Open any offer to edit specs, enter commercial rates, review compliance annexures, or export PDF/Excel.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => navigate('import-quote')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                  >
                    <FileUp className="w-4 h-4" />
                    Upload Existing Quote
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('intake')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-800 hover:bg-blue-900 rounded-lg cursor-pointer whitespace-nowrap"
                  >
                    <FilePlus2 className="w-4 h-4" />
                    New RFQ
                  </button>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-3 p-4 border-b border-slate-200 bg-slate-50/70">
                  <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
                    {(
                      [
                        ['all', 'All'],
                        ['draft', 'Draft'],
                        ['technical_submitted', 'Technical'],
                        ['priced', 'Priced'],
                        ['sent', 'Sent'],
                      ] as Array<[QuoteStatus | 'all', string]>
                    ).map(([st, lbl]) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setStatusFilter(st)}
                        className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${
                          statusFilter === st ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="search"
                      value={listSearch}
                      onChange={(e) => setListSearch(e.target.value)}
                      placeholder="Search ref, customer, project..."
                      className="h-9 pl-8 pr-3 w-64 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                    />
                  </div>
                </div>

                {filteredQuotes.length === 0 ? (
                  <div className="p-10 text-center text-sm text-slate-500">
                    No quotations match your search.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500 font-medium">
                          <th className="py-2.5 px-5 text-left">Offer Ref</th>
                          <th className="py-2.5 px-4 text-left">Customer</th>
                          <th className="py-2.5 px-4 text-left">Project / Enquiry</th>
                          <th className="py-2.5 px-4 text-right">Rows</th>
                          <th className="py-2.5 px-4 text-right">Qty</th>
                          <th className="py-2.5 px-4 text-right">Total</th>
                          <th className="py-2.5 px-4 text-left">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredQuotes.map((q) => {
                          const totals = getQuoteTotals(q.items);
                          return (
                            <tr
                              key={q.id}
                              onClick={() => openQuote(q.id)}
                              className="hover:bg-slate-50 cursor-pointer"
                            >
                              <td className="py-3 px-5 font-mono text-xs font-semibold text-blue-900 whitespace-nowrap">
                                {q.baseRef}
                                {q.revisionNo > 0 ? ` Rev ${q.revisionNo}` : ''}
                              </td>
                              <td className="py-3 px-4 text-sm font-medium text-slate-900">
                                {q.customerCompany}
                              </td>
                              <td className="py-3 px-4 text-xs text-slate-600">
                                {q.projectName || q.enquiryRef}
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-700">
                                {q.items.length}
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-700">
                                {totals.totalQty}
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums text-xs font-semibold text-slate-900 whitespace-nowrap">
                                {totals.totalValue > 0
                                  ? formatCurrency(totals.totalValue, q.currency)
                                  : 'Unpriced'}
                              </td>
                              <td className={`py-3 px-4 text-xs font-semibold whitespace-nowrap ${STATUS_TEXT_CLASS[q.status]}`}>
                                {STATUS_LABELS[q.status]}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* QUOTATION EDITOR */}
          {route === 'editor' && activeQuote && (
            <QuotationWorkspace
              quote={activeQuote}
              settings={settings}
              priceBank={priceBank}
              onBack={() => navigate('quotations')}
              onUpdate={handleUpdateQuote}
              onCreateRevision={handleCreateRevision}
              onDelete={handleDeleteQuote}
            />
          )}

          {/* PRICE BANK */}
          {route === 'price-bank' && <PriceBankView entries={priceBank} />}

          {/* COMPANY SETTINGS */}
          {route === 'settings' && (
            <CompanySettingsView
              settings={settings}
              quotations={quotations}
              onSaveSettings={setSettings}
              onImportBackup={({ quotations: nextQuotes, settings: nextSettings }) => {
                setQuotations(nextQuotes);
                setSettings(nextSettings);
              }}
              onResetSamples={handleRestoreSamples}
            />
          )}
        </main>
      </div>
    </div>
  );
}
