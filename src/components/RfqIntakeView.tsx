import { useEffect, useRef, useState } from 'react';
import {
  Upload,
  FileText,
  X,
  Loader2,
  AlertCircle,
  Plus,
  Cpu,
  Download,
} from 'lucide-react';
import {
  ChecklistItem,
  ComplianceRiskItem,
  CurrencyCode,
  DeviationRow,
  DiscrepancyItem,
  LlmProviderId,
  LlmProviderStatus,
  MissingDocItem,
  QuotationRecord,
  ValveFamily,
  ValveLineItem,
  WorkspaceSettings,
} from '../types/vti';
import {
  fileToBase64,
  generateId,
  readSpreadsheetAsText,
} from '../utils/quoteHelpers';
import { FALLBACK_PROVIDERS, fetchLlmProviders } from '../utils/llmProviders';
import { analyzeRfqLocally, downloadBoqTemplateXlsx } from '../utils/localRfqParser';
import { codifyLineItemFields } from '../utils/vtiCodifier';

interface AttachedFile {
  id: string;
  file: File;
  sizeLabel: string;
}

interface RfqIntakeViewProps {
  settings: WorkspaceSettings;
  onQuotationCreated: (quote: QuotationRecord) => void;
  onCancel: () => void;
}

interface ApiAnalysisResult {
  customerCompany?: string;
  customerAddress?: string;
  contactName?: string;
  contactEmail?: string;
  contactPhone?: string;
  enquiryRef?: string;
  enquiryDate?: string;
  projectName?: string;
  suggestedQuoteRef?: string;
  workflowType?: 'standard_valves' | 'special_sluice_gates' | 'mixed';
  isRevision?: boolean;
  previousOfferRef?: string;
  revisionNo?: number;
  revisionReason?: string;
  executiveSummary?: string;
  suggestedCurrency?: CurrencyCode;
  items?: Array<{
    tagNo?: string;
    materialCode?: string;
    vtiCode?: string;
    vtiCodeStatus?: 'OK' | 'REVIEW REQUIRED' | 'NEW CODE REQUIRED';
    vtiCodeNotes?: string;
    family?: ValveFamily;
    valveType?: string;
    qty?: number;
    application?: string;
    designStd?: string;
    testingStd?: string;
    size?: string;
    ratingClass?: string;
    endConnection?: string;
    bodyCover?: string;
    sidePiece?: string;
    trimPrimary?: string;
    trimSeat?: string;
    trimSecondary?: string;
    operation?: string;
    additionalRequirement?: string;
    remarks?: string;
    isRegret?: boolean;
    regretReason?: string;
    location?: string;
    waterLevelMm?: number;
    platformLevelMm?: number;
  }>;
  missingDocuments?: Array<{
    documentName: string;
    referencedIn?: string;
    impact: string;
  }>;
  documentDiscrepancies?: Array<{
    issue: string;
    sourceA?: string;
    sourceB?: string;
    recommendation: string;
  }>;
  complianceRisks?: Array<{
    clause: string;
    requirement: string;
    vtiDefault?: string;
    severity: 'high' | 'medium' | 'low';
    actionNeeded: string;
  }>;
  deviations?: Array<{
    annexureGroup: string;
    documentClause: string;
    pageNo?: string;
    originalText: string;
    proposedDeviation: string;
  }>;
  submissionChecklist?: Array<{
    item: string;
    requiresSignStamp: boolean;
  }>;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function RfqIntakeView({
  settings,
  onQuotationCreated,
  onCancel,
}: RfqIntakeViewProps) {
  const [emailText, setEmailText] = useState('');
  const [attachments, setAttachments] = useState<AttachedFile[]>([]);
  const [currency, setCurrency] = useState<CurrencyCode>(settings.defaultCurrency);
  const [entityId, setEntityId] = useState(settings.entities[0]?.id || 'vti-india');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [providers, setProviders] = useState<LlmProviderStatus[]>(FALLBACK_PROVIDERS);
  const [selectedProvider, setSelectedProvider] = useState<LlmProviderId>(
    settings.llmConfig?.provider || 'local'
  );
  const [selectedModel, setSelectedModel] = useState<string>(
    settings.llmConfig?.model || 'vti-rules-v1'
  );
  const [showManualCustomer, setShowManualCustomer] = useState(false);
  const [manualCustomer, setManualCustomer] = useState({
    company: '',
    address: '',
    contactName: '',
    contactEmail: '',
    contactPhone: '',
    enquiryRef: '',
    projectName: '',
  });
  const [pendingLocalAnalysis, setPendingLocalAnalysis] = useState<ApiAnalysisResult | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const errorBannerRef = useRef<HTMLDivElement>(null);

  const hasManualCustomerInput = Object.values(manualCustomer).some((v) => v.trim().length > 0);

  useEffect(() => {
    let active = true;
    fetchLlmProviders().then((data) => {
      if (!active) return;
      setProviders(data.providers);
      const preferred = settings.llmConfig?.provider || 'local';
      const preferredInfo = data.providers.find((p) => p.id === preferred);
      const chosen =
        preferredInfo && preferredInfo.configured
          ? preferredInfo
          : data.providers.find((p) => p.id === 'local') || data.providers[0];
      if (chosen) {
        setSelectedProvider(chosen.id);
        const keepModel =
          settings.llmConfig?.provider === chosen.id && settings.llmConfig?.model;
        setSelectedModel(keepModel || chosen.defaultModel);
      }
    });
    return () => {
      active = false;
    };
  }, [settings.llmConfig?.provider, settings.llmConfig?.model]);

  const activeProviderInfo =
    providers.find((p) => p.id === selectedProvider) || providers[0];

  const handleFilesSelected = (fileList: FileList | null) => {
    if (!fileList) return;
    const next: AttachedFile[] = [];
    for (const file of Array.from(fileList)) {
      next.push({
        id: generateId('att'),
        file,
        sizeLabel: formatBytes(file.size),
      });
    }
    setAttachments((prev) => [...prev, ...next]);
    setErrorMsg(null);
  };

  const removeAttachment = (id: string) => {
    setAttachments((prev) => prev.filter((a) => a.id !== id));
  };

  const handleCreateBlank = () => {
    const today = new Date().toISOString().slice(0, 10);
    const baseRef = `VTIQB${settings.nextSequenceNumber}`;
    const entity = settings.entities.find((e) => e.id === entityId) || settings.entities[0];
    const quote: QuotationRecord = {
      id: generateId('quote'),
      baseRef,
      revisionNo: 0,
      quoteDate: today,
      status: 'draft',
      currency,
      workflowType: 'standard_valves',
      executiveSummary: 'Manual quotation created directly in VTI Quotation Studio.',
      customerCompany: manualCustomer.company.trim(),
      customerAddress: manualCustomer.address.trim(),
      contactName: manualCustomer.contactName.trim(),
      contactEmail: manualCustomer.contactEmail.trim(),
      contactPhone: manualCustomer.contactPhone.trim(),
      enquiryRef: manualCustomer.enquiryRef.trim(),
      enquiryDate: today,
      projectName: manualCustomer.projectName.trim(),
      entityId: entity.id,
      signatoryId: settings.signatories[0]?.id || 'sig-priyanka',
      preparedBy: 'MANASI',
      docRevNo: '01 & 01/04/2019',
      terms: {
        ...settings.defaultTerms,
        taxes: entity.defaultTaxLabel,
      },
      notes: [...settings.defaultNotes],
      items: [
        (() => {
          const base: ValveLineItem = {
            id: generateId('item'),
            srNo: 1,
            tagNo: '',
            materialCode: '',
            valveMake: 'VTI (VALVE-TECH)',
            family: 'GATE',
            valveType: 'GATE VALVE BOLTED BONNET RISING STEM',
            qty: 1,
            application: 'NIL',
            designStd: 'API 600',
            testingStd: 'API 598',
            size: '2"',
            ratingClass: '150#',
            endConnection: 'FLANGED END ASME B16.5 RF',
            bodyCover: 'ASTM A216 GR WCB',
            sidePiece: 'ASTM A216 GR WCB',
            trimPrimary: '13% CR',
            trimSeat: 'STELLITED',
            trimSecondary: 'AISI SS 410',
            operation: 'HANDWHEEL OPERATED',
            additionalRequirement: '',
            unitPrice: null,
          };
          return { ...base, ...codifyLineItemFields(base) };
        })(),
      ],
      missingDocuments: [],
      documentDiscrepancies: [],
      complianceRisks: [],
      deviations: [],
      submissionChecklist: [],
      revisionHistory: [
        {
          revisionNo: 0,
          date: today,
          quoteRef: baseRef,
          note: 'Manual draft created',
          totalValue: 0,
        },
      ],
      updatedAt: new Date().toISOString(),
    };
    onQuotationCreated(quote);
  };

  const finalizeQuoteFromAnalysis = (a: ApiAnalysisResult) => {
    const today = new Date().toISOString().slice(0, 10);
    const baseRef =
      a.suggestedQuoteRef && a.suggestedQuoteRef.startsWith('VTIQB')
        ? a.suggestedQuoteRef.replace(/\s*Rev\s*\d+/i, '').trim()
        : `VTIQB${settings.nextSequenceNumber}`;
    const revNo = a.isRevision ? Math.max(1, a.revisionNo || 1) : 0;
    const entity = settings.entities.find((e) => e.id === entityId) || settings.entities[0];

    const items: ValveLineItem[] = (a.items || []).map((raw, idx) => {
      const base: ValveLineItem = {
        id: generateId('item'),
        srNo: idx + 1,
        tagNo: raw.tagNo || '',
        materialCode: raw.materialCode || '',
        valveMake: raw.isRegret ? '-' : 'VTI (VALVE-TECH)',
        family: raw.family || 'GATE',
        valveType: raw.valveType || '',
        qty: Math.max(1, Number(raw.qty) || 1),
        application: raw.application || 'NIL',
        designStd: raw.designStd || '-',
        testingStd: raw.testingStd || '-',
        size: raw.size || '-',
        ratingClass: raw.ratingClass || '-',
        endConnection: raw.endConnection || '-',
        bodyCover: raw.bodyCover || '-',
        sidePiece: raw.sidePiece || '-',
        trimPrimary: raw.trimPrimary || '-',
        trimSeat: raw.trimSeat || '-',
        trimSecondary: raw.family === 'PLUG' ? '' : raw.trimSecondary || '-',
        operation: raw.operation || '-',
        additionalRequirement: raw.additionalRequirement || '',
        remarks: raw.remarks || '',
        unitPrice: null,
        isRegret: Boolean(raw.isRegret),
        regretReason: raw.regretReason,
        location: raw.location,
        waterLevelMm: raw.waterLevelMm,
        platformLevelMm: raw.platformLevelMm,
      };
      const cod = codifyLineItemFields(base);
      return {
        ...base,
        vtiCode: raw.vtiCode ?? cod.vtiCode,
        vtiCodeStatus: raw.vtiCodeStatus ?? cod.vtiCodeStatus,
        vtiCodeNotes: raw.vtiCodeNotes ?? cod.vtiCodeNotes,
      };
    });

    const missingDocuments: MissingDocItem[] = (a.missingDocuments || []).map((m) => ({
      id: generateId('miss'),
      documentName: m.documentName,
      referencedIn: m.referencedIn || '',
      impact: m.impact,
      resolved: false,
    }));

    const documentDiscrepancies: DiscrepancyItem[] = (a.documentDiscrepancies || []).map((d) => ({
      id: generateId('disc'),
      issue: d.issue,
      sourceA: d.sourceA || '',
      sourceB: d.sourceB || '',
      recommendation: d.recommendation,
    }));

    const complianceRisks: ComplianceRiskItem[] = (a.complianceRisks || []).map((r) => ({
      id: generateId('risk'),
      clause: r.clause,
      requirement: r.requirement,
      vtiDefault: r.vtiDefault || '',
      severity: r.severity,
      actionNeeded: r.actionNeeded,
    }));

    const deviations: DeviationRow[] = (a.deviations || []).map((d) => ({
      id: generateId('dev'),
      annexureGroup: d.annexureGroup,
      documentClause: d.documentClause,
      pageNo: d.pageNo || '-',
      originalText: d.originalText,
      proposedDeviation: d.proposedDeviation,
    }));

    const submissionChecklist: ChecklistItem[] = (a.submissionChecklist || []).map((c) => ({
      id: generateId('chk'),
      item: c.item,
      requiresSignStamp: Boolean(c.requiresSignStamp),
      done: false,
    }));

    const quote: QuotationRecord = {
      id: generateId('quote'),
      baseRef,
      revisionNo: revNo,
      previousOfferRef: a.previousOfferRef || undefined,
      revisionReason: a.revisionReason || undefined,
      quoteDate: today,
      status: 'draft',
      currency: a.suggestedCurrency || currency,
      workflowType: a.workflowType || 'standard_valves',
      executiveSummary: a.executiveSummary || 'Extracted from customer RFQ package.',
      customerCompany: manualCustomer.company.trim() || a.customerCompany || '',
      customerAddress: manualCustomer.address.trim() || a.customerAddress || '',
      contactName: manualCustomer.contactName.trim() || a.contactName || '',
      contactEmail: manualCustomer.contactEmail.trim() || a.contactEmail || '',
      contactPhone: manualCustomer.contactPhone.trim() || a.contactPhone || '',
      enquiryRef: manualCustomer.enquiryRef.trim() || a.enquiryRef || 'RFQ',
      enquiryDate: a.enquiryDate || today,
      projectName: manualCustomer.projectName.trim() || a.projectName || '',
      entityId: entity.id,
      signatoryId: settings.signatories[0]?.id || 'sig-priyanka',
      preparedBy: 'MANASI',
      docRevNo: '01 & 01/04/2019',
      terms: {
        ...settings.defaultTerms,
        taxes: entity.defaultTaxLabel,
      },
      notes: [...settings.defaultNotes],
      items,
      missingDocuments,
      documentDiscrepancies,
      complianceRisks,
      deviations,
      submissionChecklist,
      revisionHistory: [
        {
          revisionNo: revNo,
          date: today,
          quoteRef: revNo > 0 ? `${baseRef} Rev ${revNo}` : baseRef,
          note: a.isRevision
            ? a.revisionReason || 'Revision extracted from RFQ email thread'
            : 'Extracted from incoming RFQ email and attachments',
          totalValue: 0,
        },
      ],
      sourceEmailText: emailText,
      updatedAt: new Date().toISOString(),
    };

    onQuotationCreated(quote);
  };

  const handleAnalyze = async () => {
    setPendingLocalAnalysis(null);
    if (!emailText.trim() && attachments.length === 0 && !hasManualCustomerInput) {
      setErrorMsg('Paste the customer RFQ email text, attach a BOQ / spec file, or fill in Customer & Contact Details.');
      window.setTimeout(() => errorBannerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 30);
      return;
    }

    if (!emailText.trim() && attachments.length === 0 && hasManualCustomerInput) {
      handleCreateBlank();
      return;
    }

    setIsAnalyzing(true);
    setErrorMsg(null);

    try {
      let a: ApiAnalysisResult;

      if (selectedProvider === 'local') {
        const localRes = await analyzeRfqLocally({
          emailText,
          files: attachments.map((att) => att.file),
          currencyHint: currency,
        });
        if (localRes.items.length === 0 && localRes.skippedBinaryFiles.length > 0 && !hasManualCustomerInput) {
          setPendingLocalAnalysis(localRes);
          setErrorMsg(
            `No Excel/CSV/table rows found. In Built-in Parser (No AI) mode, PDF/image files (${localRes.skippedBinaryFiles.join(', ')}) cannot be OCR'd automatically. Upload an Excel/CSV BOQ, paste rows into the email box, switch to an AI provider, or create a draft quote below and add rows manually.`
          );
          window.setTimeout(() => errorBannerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 30);
          return;
        }
        a = localRes;
      } else {
        const preparedAttachments: Array<{
          name: string;
          mimeType: string;
          dataBase64?: string;
          extractedText?: string;
        }> = [];

        for (const att of attachments) {
          const name = att.file.name;
          const lower = name.toLowerCase();
          const mime = att.file.type || 'application/octet-stream';

          if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
            const text = await readSpreadsheetAsText(att.file);
            preparedAttachments.push({ name, mimeType: 'text/csv', extractedText: text });
          } else if (
            lower.endsWith('.csv') ||
            lower.endsWith('.txt') ||
            lower.endsWith('.eml') ||
            mime.startsWith('text/')
          ) {
            const text = await att.file.text();
            preparedAttachments.push({ name, mimeType: 'text/plain', extractedText: text });
          } else if (mime === 'application/pdf' || lower.endsWith('.pdf')) {
            const dataBase64 = await fileToBase64(att.file);
            preparedAttachments.push({ name, mimeType: 'application/pdf', dataBase64 });
          } else if (mime.startsWith('image/')) {
            const dataBase64 = await fileToBase64(att.file);
            preparedAttachments.push({ name, mimeType: mime, dataBase64 });
          } else {
            const text = await att.file.text();
            preparedAttachments.push({ name, mimeType: 'text/plain', extractedText: text });
          }
        }

        const resp = await fetch('/api/rfq/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            emailText,
            attachments: preparedAttachments,
            currencyHint: currency,
            provider: selectedProvider,
            model: selectedModel,
          }),
        });

        const rawText = await resp.text();
        let payload: { analysis?: ApiAnalysisResult; error?: string } = {};
        try {
          payload = rawText ? (JSON.parse(rawText) as { analysis?: ApiAnalysisResult; error?: string }) : {};
        } catch {
          if (resp.status === 404) {
            throw new Error(
              'The RFQ analysis endpoint (/api/rfq/analyze) was not found on this deployment. Switch to "Built-in Parser (No AI / Free)" to parse Excel/CSV BOQs and email threads immediately, or redeploy with the latest serverless routes.'
            );
          }
          if (resp.status === 413) {
            throw new Error(
              'The uploaded attachments are too large for this server request. Please compress or split large PDFs (keep total upload under ~3.5 MB on Vercel).'
            );
          }
          if (resp.status === 504) {
            throw new Error(
              'The server timed out while reading the PDF. Please try attaching fewer pages or pasting the BOQ text/Excel file.'
            );
          }
          throw new Error(
            `Server returned an unexpected response (HTTP ${resp.status}). ${rawText.slice(0, 120)}`
          );
        }

        if (!resp.ok || !payload.analysis) {
          throw new Error(payload.error || 'Could not analyze RFQ package.');
        }

        a = payload.analysis;
      }
      finalizeQuoteFromAnalysis(a);
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to process RFQ. Please try again.'
      );
      window.setTimeout(() => errorBannerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 30);
    } finally {
      setIsAnalyzing(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            New RFQ Intake
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Paste the customer email thread and attach BOQ spreadsheets, spec PDFs, or screenshots to build a single combined VTI quotation and surface compliance gaps.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={downloadBoqTemplateXlsx}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            BOQ Template
          </button>
          <button
            type="button"
            onClick={handleCreateBlank}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Blank Manual Quote
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Issuing VTI Entity
            </label>
            <select
              value={entityId}
              onChange={(e) => {
                const id = e.target.value;
                setEntityId(id);
                const found = settings.entities.find((ent) => ent.id === id);
                if (found) setCurrency(found.defaultCurrency);
              }}
              className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            >
              {settings.entities.map((ent) => (
                <option key={ent.id} value={ent.id}>
                  {ent.label} - {ent.companyName}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Quotation Currency
            </label>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg h-10">
              {(['INR', 'USD', 'AED'] as CurrencyCode[]).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setCurrency(code)}
                  className={`flex-1 h-8 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    currency === code
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {code}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Parser / Model Selector */}
        <div className="p-4 rounded-lg border border-slate-200 bg-slate-50/70 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800">
              <Cpu className="w-4 h-4 text-blue-700" />
              RFQ Parser Mode
            </div>
            <span className="text-[11px] text-slate-500">
              No API key required for Built-in Parser
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Parser / Provider
              </label>
              <select
                value={selectedProvider}
                onChange={(e) => {
                  const nextId = e.target.value as LlmProviderId;
                  setSelectedProvider(nextId);
                  const found = providers.find((p) => p.id === nextId);
                  if (found) setSelectedModel(found.defaultModel);
                  setErrorMsg(null);
                }}
                className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              >
                {providers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label} {p.id === 'local' ? '· Free' : p.configured ? '· Ready' : '· Not configured'}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Engine / Model
              </label>
              {activeProviderInfo.id === 'custom' ? (
                <input
                  value={selectedModel}
                  onChange={(e) => setSelectedModel(e.target.value)}
                  placeholder="e.g. gpt-4o-mini or meta-llama/..."
                  className="w-full h-9 px-2.5 text-xs font-mono bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              ) : (
                <select
                  value={selectedModel}
                  onChange={(e) => setSelectedModel(e.target.value)}
                  disabled={activeProviderInfo.id === 'local'}
                  className="w-full h-9 px-2.5 text-xs font-mono bg-white disabled:bg-slate-100 disabled:text-slate-500 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                >
                  {activeProviderInfo.models.map((m) => (
                    <option key={m} value={m}>
                      {m === 'vti-rules-v1' ? 'On-Device Rule Engine (Excel/CSV/Email)' : m}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>
          {activeProviderInfo.id === 'local' && (
            <div className="text-[11px] text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-md px-3 py-2">
              Runs 100% locally in your browser with zero API cost. Attach an <strong>.xlsx / .xls / .csv BOQ</strong> (or download the <strong>BOQ Template</strong> above), or paste tabular rows straight from Excel into the email box. It auto-extracts customer/contact details from emails, signatures, and Excel headers, cleans typos, flags CPVC regret lines, and checks tender terms.
            </div>
          )}
          {activeProviderInfo.id !== 'local' && !activeProviderInfo.configured && (
            <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
              {activeProviderInfo.label} requires{' '}
              <span className="font-mono font-semibold">
                {activeProviderInfo.requiredEnvVars.join(', ')}
              </span>{' '}
              in your server or Vercel Environment Variables (then redeploy). Or switch to <strong>Built-in Parser (No AI / Free)</strong> above.
            </div>
          )}
          {activeProviderInfo.id !== 'local' && activeProviderInfo.configured && !activeProviderInfo.supportsPdfDirect && (
            <div className="text-[11px] text-slate-600">
              This custom endpoint processes email text, Excel/CSV BOQs, and images. For scanned PDFs, choose Gemini, OpenAI, or Claude.
            </div>
          )}
        </div>

        <div>
          <label
            htmlFor="rfq-email-text"
            className="block text-xs font-medium text-slate-700 mb-1.5"
          >
            Customer RFQ Email / Trailing Thread
          </label>
          <textarea
            id="rfq-email-text"
            rows={8}
            value={emailText}
            onChange={(e) => setEmailText(e.target.value)}
            placeholder="Paste the full email text here (From, Subject, Project, BOQ notes, or revision instructions referencing an earlier VTIQB offer)..."
            className="w-full p-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 resize-y"
          />
        </div>

        {/* Optional Manual Customer Details */}
        <div className="rounded-lg border border-slate-200 bg-slate-50/60">
          <button
            type="button"
            onClick={() => setShowManualCustomer((v) => !v)}
            className="w-full flex items-center justify-between px-4 py-2.5 text-xs font-medium text-slate-700 hover:text-slate-900 cursor-pointer"
          >
            <span>Customer &amp; Contact Details (Optional — leave blank to auto-detect)</span>
            <span className="text-blue-700">{showManualCustomer ? 'Hide' : 'Fill manually'}</span>
          </button>
          {showManualCustomer && (
            <div className="px-4 pb-4 pt-1 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs border-t border-slate-200">
              <div>
                <label className="block text-slate-600 mb-1">Company Name</label>
                <input
                  value={manualCustomer.company}
                  onChange={(e) => setManualCustomer((prev) => ({ ...prev, company: e.target.value }))}
                  placeholder="Auto-detect from email / Excel"
                  className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg text-slate-900"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">Kind Attention</label>
                <input
                  value={manualCustomer.contactName}
                  onChange={(e) => setManualCustomer((prev) => ({ ...prev, contactName: e.target.value }))}
                  placeholder="Contact person name"
                  className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg text-slate-900"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">Contact Email</label>
                <input
                  value={manualCustomer.contactEmail}
                  onChange={(e) => setManualCustomer((prev) => ({ ...prev, contactEmail: e.target.value }))}
                  placeholder="buyer@company.com"
                  className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg text-slate-900"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">Contact Phone</label>
                <input
                  value={manualCustomer.contactPhone}
                  onChange={(e) => setManualCustomer((prev) => ({ ...prev, contactPhone: e.target.value }))}
                  placeholder="+91 ..."
                  className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg text-slate-900"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-slate-600 mb-1">Customer Address / Delivery Location</label>
                <input
                  value={manualCustomer.address}
                  onChange={(e) => setManualCustomer((prev) => ({ ...prev, address: e.target.value }))}
                  placeholder="Plant / office address"
                  className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg text-slate-900"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">Enquiry / RFQ Ref</label>
                <input
                  value={manualCustomer.enquiryRef}
                  onChange={(e) => setManualCustomer((prev) => ({ ...prev, enquiryRef: e.target.value }))}
                  placeholder="Auto-detect"
                  className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg text-slate-900"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">Project Name</label>
                <input
                  value={manualCustomer.projectName}
                  onChange={(e) => setManualCustomer((prev) => ({ ...prev, projectName: e.target.value }))}
                  placeholder="Auto-detect"
                  className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg text-slate-900"
                />
              </div>
            </div>
          )}
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1.5">
            Attachments (PDF specs, BOQ Excel/CSV, PNG/JPG screenshots, .eml/.txt)
          </label>
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              handleFilesSelected(e.dataTransfer.files);
            }}
            onClick={() => fileInputRef.current?.click()}
            className="border border-dashed border-slate-300 hover:border-blue-500 rounded-lg p-6 text-center bg-slate-50/70 hover:bg-blue-50/30 transition-colors cursor-pointer"
          >
            <Upload className="w-6 h-6 text-slate-500 mx-auto mb-2" />
            <div className="text-sm font-medium text-slate-800">
              Drop RFQ files here or click to browse
            </div>
            <div className="text-xs text-slate-500 mt-1">
              Supports .pdf, .xlsx, .xls, .csv, .png, .jpg, .txt, .eml
            </div>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".pdf,.xlsx,.xls,.csv,.png,.jpg,.jpeg,.webp,.txt,.eml"
              onChange={(e) => {
                handleFilesSelected(e.target.files);
                e.target.value = '';
              }}
              className="hidden"
            />
          </div>

          {attachments.length > 0 && (
            <ul className="mt-3 divide-y divide-slate-200 border border-slate-200 rounded-lg bg-white">
              {attachments.map((att) => (
                <li
                  key={att.id}
                  className="flex items-center justify-between gap-3 px-3 py-2 text-sm"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                    <span className="truncate text-slate-800">{att.file.name}</span>
                    <span className="text-xs text-slate-500 font-mono tabular-nums shrink-0">
                      {att.sizeLabel}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeAttachment(att.id)}
                    aria-label={`Remove ${att.file.name}`}
                    className="p-1 text-slate-400 hover:text-red-600 transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {errorMsg && (
          <div
            ref={errorBannerRef}
            role="alert"
            className="flex flex-wrap items-start justify-between gap-3 p-4 rounded-lg border border-red-200 bg-red-50 text-red-900 text-sm"
          >
            <div className="flex items-start gap-3 min-w-0 flex-1">
              <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              <div>{errorMsg}</div>
            </div>
            {pendingLocalAnalysis && (
              <button
                type="button"
                onClick={() => finalizeQuoteFromAnalysis(pendingLocalAnalysis)}
                className="px-3 py-1.5 text-xs font-medium text-red-900 bg-white border border-red-300 rounded-lg hover:bg-red-100 cursor-pointer whitespace-nowrap shrink-0"
              >
                Create Draft Quote Anyway
              </button>
            )}
          </div>
        )}

        <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200">
          <button
            type="button"
            onClick={onCancel}
            disabled={isAnalyzing}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleAnalyze}
            disabled={isAnalyzing}
            className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-blue-800 hover:bg-blue-900 disabled:bg-blue-400 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            {isAnalyzing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Analyzing RFQ Package...
              </>
            ) : (
              'Extract & Build Quotation'
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
