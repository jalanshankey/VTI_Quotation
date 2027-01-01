import { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileUp,
  Hash,
  Loader2,
  RefreshCw,
  Upload,
  X,
} from 'lucide-react';
import {
  CurrencyCode,
  QuotationRecord,
  ValveFamily,
  WorkspaceSettings,
} from '../types/vti';
import { FAMILY_META, FAMILY_ORDER } from '../data/vtiDefaults';
import { CodifierSegmentKey } from '../data/vtiCodifierTables';
import {
  buildQuotationFromImport,
  columnNumberToLetter,
  generateOriginalExcelWithVtiCodes,
  ImportedQuoteRow,
  inspectExistingQuotationFile,
  ParsedExistingQuotation,
  triggerBlobDownload,
} from '../utils/existingQuoteImporter';
import {
  buildCodeWithOverrides,
  codifyLineItemFields,
  generateVtiCode,
} from '../utils/vtiCodifier';
import { formatCurrency } from '../utils/quoteHelpers';

interface ExistingQuoteImportViewProps {
  settings: WorkspaceSettings;
  onAddQuotation: (quote: QuotationRecord) => void;
  onOpenQuotation: (quoteId: string) => void;
  onCancel: () => void;
}

export function ExistingQuoteImportView({
  settings,
  onAddQuotation,
  onOpenQuotation,
  onCancel,
}: ExistingQuoteImportViewProps) {
  const [parsed, setParsed] = useState<ParsedExistingQuotation | null>(null);
  const [entityId, setEntityId] = useState(settings.entities[0]?.id || 'vti-india');
  const [isReading, setIsReading] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [savedQuoteId, setSavedQuoteId] = useState<string | null>(null);
  const [inspectRowId, setInspectRowId] = useState<string | null>(null);
  const [segmentOverrides, setSegmentOverrides] = useState<
    Partial<Record<CodifierSegmentKey, string>>
  >({});
  const [rowSearch, setRowSearch] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFilePicked = async (fileList: FileList | null) => {
    const file = fileList?.[0];
    if (!file) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setSavedQuoteId(null);
    setIsReading(true);

    try {
      const result = await inspectExistingQuotationFile(file, settings.defaultCurrency);
      if (result.rows.length === 0) {
        setErrorMsg(
          'No quotation line-item table was detected in this file. Make sure the sheet includes column headers such as Description / Valve Type, Size, Qty, Class, Body, or Tag No.'
        );
        setParsed(null);
        return;
      }
      setParsed(result);
      setStatusMsg(
        `Loaded ${result.rows.length} line item(s) from ${result.sheets.length} sheet(s) in "${result.fileName}". Review VTI codes below, then add to Quotations and download the same Excel with VTI codes.`
      );
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Could not read the uploaded quotation spreadsheet.'
      );
      setParsed(null);
    } finally {
      setIsReading(false);
    }
  };

  const updateRow = (rowId: string, patch: Partial<ImportedQuoteRow>) => {
    setParsed((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        rows: prev.rows.map((r) => (r.id === rowId ? { ...r, ...patch } : r)),
      };
    });
  };

  const regenerateRowCode = (row: ImportedQuoteRow) => {
    const cod = codifyLineItemFields(row);
    updateRow(row.id, { ...cod, manualVtiOverride: false });
    setStatusMsg(
      cod.vtiCode
        ? `Row ${row.excelRowNumber}: Generated ${cod.vtiCode} (${cod.vtiCodeStatus}).`
        : `Row ${row.excelRowNumber}: Needs review/new code — click Inspect to see segment details.`
    );
  };

  const regenerateAllCodes = () => {
    if (!parsed) return;
    let ok = 0;
    let review = 0;
    let missing = 0;
    const nextRows = parsed.rows.map((row) => {
      if (row.isRegret) return row;
      const cod = codifyLineItemFields(row);
      if (cod.vtiCodeStatus === 'OK') ok += 1;
      else if (cod.vtiCodeStatus === 'REVIEW REQUIRED') review += 1;
      else missing += 1;
      return { ...row, ...cod, manualVtiOverride: false };
    });
    setParsed({ ...parsed, rows: nextRows });
    setStatusMsg(
      `Regenerated VTI codes: ${ok} exact, ${review} review required (NA/conflict), ${missing} need new code.`
    );
  };

  const updateSheetTargetCol = (sheetName: string, colNumber: number) => {
    setParsed((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        sheets: prev.sheets.map((s) =>
          s.sheetName === sheetName
            ? {
                ...s,
                targetVtiColNumber: Math.max(1, colNumber),
                existingVtiColNumber:
                  s.existingVtiColNumber === colNumber ? colNumber : null,
              }
            : s
        ),
      };
    });
  };

  const handleDownloadSameExcel = async () => {
    if (!parsed) return;
    setErrorMsg(null);
    setIsExporting(true);
    try {
      const { blob, fileName, preservedFormatting } =
        await generateOriginalExcelWithVtiCodes(parsed);
      triggerBlobDownload(blob, fileName);
      setStatusMsg(
        preservedFormatting
          ? `Downloaded "${fileName}" with VTI CODE added and original Excel formatting preserved.`
          : `Downloaded "${fileName}" with VTI CODE added.`
      );
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Failed to export the Excel file with VTI codes.'
      );
    } finally {
      setIsExporting(false);
    }
  };

  const handleApproveAndAdd = () => {
    if (!parsed) return;
    const record = buildQuotationFromImport({ parsed, settings, entityId });
    onAddQuotation(record);
    setSavedQuoteId(record.id);
    setStatusMsg(
      `Added "${record.baseRef}" (${record.items.length} item(s)) to Quotations. You can still download the original formatted Excel with VTI codes right here.`
    );
  };

  const stats = useMemo(() => {
    if (!parsed) {
      return { total: 0, exact: 0, review: 0, newCode: 0, coded: 0, totalValue: 0 };
    }
    let exact = 0;
    let review = 0;
    let newCode = 0;
    let coded = 0;
    let totalValue = 0;
    for (const r of parsed.rows) {
      if (r.vtiCode && r.vtiCode.trim()) coded += 1;
      if (r.vtiCodeStatus === 'OK') exact += 1;
      else if (r.vtiCodeStatus === 'NEW CODE REQUIRED') newCode += 1;
      else review += 1;
      if (!r.isRegret && r.unitPrice && r.unitPrice > 0) {
        totalValue += r.unitPrice * r.qty;
      }
    }
    return { total: parsed.rows.length, exact, review, newCode, coded, totalValue };
  }, [parsed]);

  const visibleRows = useMemo(() => {
    if (!parsed) return [];
    const q = rowSearch.trim().toLowerCase();
    if (!q) return parsed.rows;
    return parsed.rows.filter(
      (r) =>
        (r.tagNo || '').toLowerCase().includes(q) ||
        (r.materialCode || '').toLowerCase().includes(q) ||
        (r.vtiCode || '').toLowerCase().includes(q) ||
        (r.valveType || '').toLowerCase().includes(q) ||
        (r.bodyCover || '').toLowerCase().includes(q) ||
        (r.size || '').toLowerCase().includes(q) ||
        (r.sheetName || '').toLowerCase().includes(q)
    );
  }, [parsed, rowSearch]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Upload Existing Quotation
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Upload an already-made Excel quotation, review every item with generated VTI FG codes (prefix <span className="font-mono font-semibold text-slate-900">F</span>, 31 chars), add it to your Quotations list, and download the exact same Excel with VTI codes without changing its format.
          </p>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
        >
          Back to Quotations
        </button>
      </div>

      {/* Upload Dropzone */}
      <div className="bg-white border border-slate-200 rounded-lg p-5">
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            handleFilePicked(e.dataTransfer.files);
          }}
          onClick={() => fileInputRef.current?.click()}
          className="border border-dashed border-slate-300 hover:border-blue-500 rounded-lg p-7 text-center bg-slate-50/70 hover:bg-blue-50/30 transition-colors cursor-pointer"
        >
          {isReading ? (
            <Loader2 className="w-7 h-7 text-blue-700 mx-auto mb-2 animate-spin" />
          ) : (
            <Upload className="w-7 h-7 text-slate-500 mx-auto mb-2" />
          )}
          <div className="text-sm font-medium text-slate-900">
            {parsed
              ? `Loaded: ${parsed.fileName} — click or drop to replace`
              : 'Drop an existing quotation spreadsheet (.xlsx, .xls, .csv) here or click to browse'}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            For <strong>.xlsx</strong> files, all original formatting, borders, fonts, colors, formulas, merged cells, logos, and print layout are kept intact when downloading back with VTI codes.
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={(e) => {
              handleFilePicked(e.target.files);
              e.target.value = '';
            }}
            className="hidden"
          />
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-2.5 p-4 rounded-lg border border-red-200 bg-red-50 text-red-900 text-sm"
        >
          <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
          <div>{errorMsg}</div>
        </div>
      )}

      {statusMsg && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-900 text-xs font-medium">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{statusMsg}</span>
          </div>
          {savedQuoteId && (
            <button
              type="button"
              onClick={() => onOpenQuotation(savedQuoteId)}
              className="px-3 py-1 bg-white border border-emerald-300 rounded-md text-emerald-900 hover:bg-emerald-100 cursor-pointer whitespace-nowrap"
            >
              Open in Quotation Editor
            </button>
          )}
        </div>
      )}

      {parsed && (
        <>
          {/* Summary KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="bg-white border border-slate-200 rounded-lg p-3.5">
              <div className="text-[11px] text-slate-500">Total Items</div>
              <div className="text-xl font-semibold font-mono tabular-nums text-slate-900 mt-0.5">
                {stats.total}
              </div>
              <div className="text-[11px] text-slate-500">
                {stats.coded} with code ready
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-3.5">
              <div className="text-[11px] text-slate-500">Exact VTI Codes</div>
              <div className="text-xl font-semibold font-mono tabular-nums text-emerald-700 mt-0.5">
                {stats.exact}
              </div>
              <div className="text-[11px] text-slate-500">All 17 segments matched</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-3.5">
              <div className="text-[11px] text-slate-500">Review Required</div>
              <div className="text-xl font-semibold font-mono tabular-nums text-amber-700 mt-0.5">
                {stats.review}
              </div>
              <div className="text-[11px] text-slate-500">NA defaults or conflict</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-3.5">
              <div className="text-[11px] text-slate-500">New Code Needed</div>
              <div className="text-xl font-semibold font-mono tabular-nums text-red-700 mt-0.5">
                {stats.newCode}
              </div>
              <div className="text-[11px] text-slate-500">Click Inspect to fix</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-3.5">
              <div className="text-[11px] text-slate-500">Detected Value</div>
              <div className="text-xl font-semibold font-mono tabular-nums text-slate-900 mt-0.5">
                {stats.totalValue > 0
                  ? formatCurrency(stats.totalValue, parsed.currency)
                  : 'Unpriced'}
              </div>
              <div className="text-[11px] text-slate-500">{parsed.currency}</div>
            </div>
          </div>

          {/* Detected Header Metadata & Target Column Info */}
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
              <h2 className="text-sm font-semibold text-slate-900">
                Quotation Details &amp; Excel VTI Code Column
              </h2>
              <span className="text-[11px] text-slate-500">
                Note: FG prefix is <strong className="font-mono text-slate-800">F</strong> followed by Valve Type code (e.g.{' '}
                <span className="font-mono">FA01</span> Gate, <span className="font-mono">FB01</span> Globe,{' '}
                <span className="font-mono">FC02</span> Ball, <span className="font-mono">FE04</span> Butterfly)
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="block text-slate-600 mb-1">Offer Ref</label>
                <input
                  value={parsed.quoteRef}
                  onChange={(e) => setParsed({ ...parsed, quoteRef: e.target.value })}
                  placeholder={`Auto: VTIQB${settings.nextSequenceNumber}`}
                  className="w-full h-9 px-2.5 font-mono border border-slate-300 rounded-lg text-slate-900"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">Customer Company</label>
                <input
                  value={parsed.customerCompany}
                  onChange={(e) => setParsed({ ...parsed, customerCompany: e.target.value })}
                  className="w-full h-9 px-2.5 border border-slate-300 rounded-lg text-slate-900"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">Kind Attention</label>
                <input
                  value={parsed.contactName}
                  onChange={(e) => setParsed({ ...parsed, contactName: e.target.value })}
                  className="w-full h-9 px-2.5 border border-slate-300 rounded-lg text-slate-900"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">Enquiry Ref</label>
                <input
                  value={parsed.enquiryRef}
                  onChange={(e) => setParsed({ ...parsed, enquiryRef: e.target.value })}
                  className="w-full h-9 px-2.5 border border-slate-300 rounded-lg text-slate-900"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">Email</label>
                <input
                  value={parsed.contactEmail}
                  onChange={(e) => setParsed({ ...parsed, contactEmail: e.target.value })}
                  className="w-full h-9 px-2.5 border border-slate-300 rounded-lg text-slate-900"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">Phone</label>
                <input
                  value={parsed.contactPhone}
                  onChange={(e) => setParsed({ ...parsed, contactPhone: e.target.value })}
                  className="w-full h-9 px-2.5 border border-slate-300 rounded-lg text-slate-900"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">Issuing Entity</label>
                <select
                  value={entityId}
                  onChange={(e) => setEntityId(e.target.value)}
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
                <label className="block text-slate-600 mb-1">Currency</label>
                <select
                  value={parsed.currency}
                  onChange={(e) =>
                    setParsed({ ...parsed, currency: e.target.value as CurrencyCode })
                  }
                  className="w-full h-9 px-2.5 border border-slate-300 rounded-lg bg-white text-slate-900"
                >
                  <option value="INR">INR</option>
                  <option value="USD">USD</option>
                  <option value="AED">AED</option>
                </select>
              </div>
            </div>

            {/* Per-sheet column placement */}
            <div className="pt-2 border-t border-slate-100 space-y-2">
              <div className="text-[11px] font-medium text-slate-600">
                Detected Excel Sheet(s) for VTI Code Output:
              </div>
              <div className="flex flex-wrap gap-3">
                {parsed.sheets.map((s) => (
                  <div
                    key={s.sheetName}
                    className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                    <span className="font-semibold text-slate-800">{s.sheetName}</span>
                    <span className="text-slate-500">
                      (Header row {s.headerRowNumber}, {s.rowCount} items)
                    </span>
                    <span className="text-slate-600">→ Col</span>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={s.targetVtiColNumber}
                      onChange={(e) =>
                        updateSheetTargetCol(
                          s.sheetName,
                          Math.max(1, Number(e.target.value) || s.lastColNumber + 1)
                        )
                      }
                      aria-label={`Target VTI code column number for ${s.sheetName}`}
                      className="w-14 h-6 px-1.5 text-center font-mono text-xs bg-white border border-slate-300 rounded"
                    />
                    <span className="font-mono font-semibold text-blue-900">
                      ({columnNumberToLetter(s.targetVtiColNumber)})
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Review Table + Action Bar */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 border-b border-slate-200 bg-slate-50/70">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="search"
                  value={rowSearch}
                  onChange={(e) => setRowSearch(e.target.value)}
                  placeholder="Filter tag, mat. code, VTI code, desc..."
                  className="h-8 w-60 px-2.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-900"
                />
                <button
                  type="button"
                  onClick={regenerateAllCodes}
                  className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 cursor-pointer whitespace-nowrap"
                >
                  <Hash className="w-3.5 h-3.5" />
                  Regenerate All VTI Codes
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={handleDownloadSameExcel}
                  className="inline-flex items-center gap-1.5 h-8 px-3.5 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                >
                  {isExporting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  Download Same Excel + VTI Codes
                </button>
                <button
                  type="button"
                  onClick={handleApproveAndAdd}
                  className="inline-flex items-center gap-1.5 h-8 px-3.5 text-xs font-medium text-white bg-blue-800 hover:bg-blue-900 rounded-lg cursor-pointer whitespace-nowrap"
                >
                  <FileUp className="w-3.5 h-3.5" />
                  {savedQuoteId ? 'Add Again as Copy' : 'Approve & Add to Quotations'}
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse min-w-[1380px]">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-medium">
                    <th className="py-2.5 px-2.5 text-center w-20">Sheet / Row</th>
                    <th className="py-2.5 px-2 text-left w-24">Family</th>
                    <th className="py-2.5 px-2 text-left w-32">Tag / Mat. Code</th>
                    <th className="py-2.5 px-2 text-left min-w-[230px]">Description &amp; Specs</th>
                    <th className="py-2.5 px-2 text-left w-24">Size / Class</th>
                    <th className="py-2.5 px-2 text-right w-14">Qty</th>
                    <th className="py-2.5 px-2 text-right w-24">Unit Price</th>
                    <th className="py-2.5 px-2 text-left w-64">VTI Code (FG · 31 chars)</th>
                    <th className="py-2.5 px-2 text-center w-28">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleRows.map((row) => (
                    <tr key={row.id} className="align-top hover:bg-slate-50/80">
                      <td className="py-2.5 px-2.5 text-center text-[11px] text-slate-500">
                        <div className="font-medium text-slate-700 truncate max-w-[74px]">
                          {row.sheetName}
                        </div>
                        <div className="font-mono">Row {row.excelRowNumber}</div>
                      </td>
                      <td className="py-2.5 px-2">
                        <select
                          aria-label="Valve family"
                          value={row.family}
                          onChange={(e) => {
                            const nextFam = e.target.value as ValveFamily;
                            const updated = { ...row, family: nextFam };
                            updateRow(row.id, {
                              family: nextFam,
                              ...codifyLineItemFields(updated),
                            });
                          }}
                          className="w-full px-1.5 py-1 text-[11px] bg-white border border-slate-200 rounded"
                        >
                          {FAMILY_ORDER.map((f) => (
                            <option key={f} value={f}>
                              {FAMILY_META[f].shortLabel}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2.5 px-2 space-y-1">
                        <input
                          value={row.tagNo}
                          onChange={(e) => updateRow(row.id, { tagNo: e.target.value })}
                          placeholder="Customer tag"
                          className="w-full px-1.5 py-0.5 font-mono text-[10.5px] bg-white border border-slate-200 rounded"
                        />
                        <input
                          value={row.materialCode || ''}
                          onChange={(e) => updateRow(row.id, { materialCode: e.target.value })}
                          placeholder="Mat. code"
                          className="w-full px-1.5 py-0.5 font-mono text-[10.5px] bg-white border border-slate-200 rounded text-slate-700"
                        />
                      </td>
                      <td className="py-2.5 px-2 space-y-0.5">
                        <div className="font-medium text-slate-900">{row.valveType}</div>
                        <div className="text-[10.5px] text-slate-500">
                          Body: {row.bodyCover} · Seat: {row.trimSeat} · Obt: {row.trimPrimary} ·
                          Shaft: {row.trimSecondary || '-'} · Op: {row.operation}
                        </div>
                      </td>
                      <td className="py-2.5 px-2 font-mono text-[11px]">
                        <div className="text-slate-900">{row.size}</div>
                        <div className="text-slate-500">{row.ratingClass}</div>
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-900">
                        {row.qty}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-800">
                        {row.isRegret
                          ? 'REGRET'
                          : row.unitPrice !== null
                            ? formatCurrency(row.unitPrice, parsed.currency)
                            : '-'}
                      </td>
                      <td className="py-2.5 px-2">
                        <div className="flex items-center gap-1">
                          <input
                            value={row.vtiCode || ''}
                            onChange={(e) =>
                              updateRow(row.id, {
                                vtiCode: e.target.value,
                                manualVtiOverride: true,
                              })
                            }
                            placeholder="Incomplete — inspect"
                            className="w-full px-2 py-1 font-mono text-[10.5px] bg-blue-50/40 border border-blue-200 rounded text-blue-950 focus:border-blue-600 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => regenerateRowCode(row)}
                            title="Regenerate VTI code from row specs"
                            className="p-1 text-slate-400 hover:text-blue-700 cursor-pointer shrink-0"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        {row.vtiCodeNotes && (
                          <div className="text-[10px] text-slate-500 mt-0.5 line-clamp-2">
                            {row.vtiCodeNotes}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-2 text-center">
                        <button
                          type="button"
                          onClick={() => {
                            setSegmentOverrides({});
                            setInspectRowId(row.id);
                          }}
                          className={`text-[11px] font-semibold hover:underline cursor-pointer ${
                            row.vtiCodeStatus === 'OK'
                              ? 'text-emerald-700'
                              : row.vtiCodeStatus === 'NEW CODE REQUIRED'
                                ? 'text-red-700'
                                : 'text-amber-700'
                          }`}
                        >
                          {row.vtiCodeStatus === 'OK'
                            ? 'OK · Inspect'
                            : row.vtiCodeStatus === 'NEW CODE REQUIRED'
                              ? 'New Code · Fix'
                              : 'Review · Fix'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Segment Inspector / Conflict Picker Modal */}
      {(() => {
        if (!parsed || !inspectRowId) return null;
        const target = parsed.rows.find((r) => r.id === inspectRowId);
        if (!target) return null;
        const result =
          Object.keys(segmentOverrides).length > 0
            ? buildCodeWithOverrides(target, segmentOverrides)
            : generateVtiCode(target);

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
            <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden">
              <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-200 bg-slate-50">
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-slate-900">
                    VTI Item Codifier · {target.sheetName} Row {target.excelRowNumber}
                  </h3>
                  <div className="text-xs text-slate-600 truncate">
                    Prefix <strong>F</strong> = Finished Goods · 31 chars · {target.valveType}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setInspectRowId(null)}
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
                      updateRow(target.id, {
                        vtiCode: result.code,
                        vtiCodeStatus: result.status,
                        vtiCodeNotes: result.notes.join(' | '),
                      });
                      setInspectRowId(null);
                      setStatusMsg(`Applied VTI code ${result.code} to row ${target.excelRowNumber}.`);
                    }}
                    className="px-3.5 py-2 text-xs font-medium text-white bg-blue-800 hover:bg-blue-900 disabled:bg-slate-300 rounded-lg cursor-pointer whitespace-nowrap"
                  >
                    Apply Code to Row
                  </button>
                </div>

                {result.segments.length > 0 && (
                  <div className="border border-slate-200 rounded-lg overflow-hidden">
                    <table className="w-full text-[11px] border-collapse">
                      <thead>
                        <tr className="bg-slate-100 text-slate-700">
                          <th className="p-2 text-left font-medium">Attribute</th>
                          <th className="p-2 text-left font-medium">Input Value</th>
                          <th className="p-2 text-left font-medium">Matched VTI Entry</th>
                          <th className="p-2 text-left font-medium w-24">Code</th>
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
                                  <span className="text-[10px] text-amber-800">Pick code:</span>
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
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
