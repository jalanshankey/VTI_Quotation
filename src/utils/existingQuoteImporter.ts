import ExcelJS from 'exceljs';
import * as XLSX from 'xlsx';
import {
  CurrencyCode,
  QuotationRecord,
  ValveFamily,
  ValveLineItem,
  WorkspaceSettings,
} from '../types/vti';
import {
  classifyValveFamily,
  cleanText,
  extractEmailMetadata,
  extractKvLinesFromRows,
  extractSpecFieldsFromText,
  isPlasticRegret,
  parsePositiveNumber,
} from './localRfqParser';
import { generateId } from './quoteHelpers';
import { codifyLineItemFields, VtiCodeStatus } from './vtiCodifier';

export interface ImportedSheetMeta {
  sheetName: string;
  headerRowNumber: number; // 1-indexed Excel row number
  lastColNumber: number; // 1-indexed rightmost header column
  existingVtiColNumber: number | null; // 1-indexed if sheet already has a VTI CODE column
  targetVtiColNumber: number; // 1-indexed column where VTI CODE will be written
  rowCount: number;
  headers: string[];
}

export interface ImportedQuoteRow extends ValveLineItem {
  sheetName: string;
  excelRowNumber: number; // 1-indexed Excel row number in original workbook
  manualVtiOverride?: boolean;
}

export interface ParsedExistingQuotation {
  fileName: string;
  fileExt: 'xlsx' | 'xls' | 'csv';
  originalBuffer: ArrayBuffer;
  customerCompany: string;
  customerAddress: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  quoteRef: string;
  quoteDate: string;
  enquiryRef: string;
  enquiryDate: string;
  projectName: string;
  currency: CurrencyCode;
  sheets: ImportedSheetMeta[];
  skippedSheets: string[];
  rows: ImportedQuoteRow[];
}

type ImportField =
  | 'vtiCode'
  | 'materialCode'
  | 'tagNo'
  | 'valveType'
  | 'details'
  | 'qty'
  | 'unitPrice'
  | 'size'
  | 'ratingClass'
  | 'endConnection'
  | 'bodyCover'
  | 'sidePiece'
  | 'trimPrimary'
  | 'trimSeat'
  | 'trimSecondary'
  | 'operation'
  | 'application'
  | 'designStd'
  | 'testingStd'
  | 'valveMake'
  | 'location'
  | 'waterLevelMm'
  | 'platformLevelMm'
  | 'remarks';

const IMPORT_HEADER_RULES: Array<[ImportField, RegExp]> = [
  ['vtiCode', /\b(vti\s*(?:item\s*)?code|vti\s*codification|fg\s*code|vti\s*fg\s*code)\b/i],
  [
    'materialCode',
    /\b(material\s*code|mat\.?\s*code|matl\.?\s*code|item\s*code|sap\s*code|stock\s*code|part\s*code|sku|customer\s*code|erp\s*code|code\s*no)\b/i,
  ],
  ['tagNo', /\b(customer\s*tag(?:\s*no\.?)?|tag\s*no\.?|valve\s*tag|\btag\b|pid\s*no|ga\s*no)\b/i],
  ['valveMake', /\b(valve\s*make|\bmake\b|brand|manufacturer)\b/i],
  [
    'valveType',
    /(type\s*of\s*valve|valve\s*type|equipment\s*type|item\s*desc|description|particulars|nomenclature|speci?fication|short\s*text)/i,
  ],
  [
    'details',
    /\b(details?|item\s*details?|spec\s*details?|technical\s*details?|long\s*text|valve\s*details?)\b/i,
  ],
  ['qty', /\b(qty|quantity|nos|reqd|required\s*qty)\b/i],
  ['unitPrice', /(unit\s*(?:price|rate|cost)|rate\s*\/\s*unit|price\s*\/\s*unit|basic\s*(?:price|rate)|\brate\b|unit\s*\()/i],
  ['waterLevelMm', /(water\s*level|head\s*level)/i],
  ['platformLevelMm', /(platform|operating\s*level)/i],
  ['size', /\b(size|dn|nb|w\s*x\s*h|nominal\s*size|diameter)\b/i],
  ['ratingClass', /(pressure\s*class|class\s*rating|\brating\b|\bclass\b|\bpn\b)/i],
  ['endConnection', /(end\s*conn|end\s*type|\bends?\b)/i],
  [
    'sidePiece',
    /(side\s*pi?e?ce|end\s*pi?e?ce|end\s*cover|moc\s*of\s*bonnet|\bbonnet\b|body\s*cover|\bcover\b)/i,
  ],
  [
    'bodyCover',
    /(moc\s*of\s*body|body\s*moc|body\s*material|body\s*casing|\bcasing\b|\bbody\b|\bm\.?o\.?c\.?\b)/i,
  ],
  [
    'trimPrimary',
    /(obturator|moc\s*of\s*disc|closure\s*member|\bdis[ck]\b|\bwedge\b|\bball\b|\bplug\b|\bvane\b|flapper|diaphragm|\btrim\b)/i,
  ],
  ['trimSeat', /(moc\s*of\s*seat|body\s*seat|seat\s*ring|soft\s*seat|\bseat\b|\bseal\b|\bliner\b|\blining\b)/i],
  ['trimSecondary', /(moc\s*of\s*stem|\bshaft\b|\bstem\b|\bspindle\b|hinge)/i],
  ['operation', /(actuation|operation|operator|actuator|drive|lever\s*\/\s*gear)/i],
  ['application', /(service\s*media|service|media|fluid|application|\bapp\.?\b)/i],
  ['designStd', /(design\s*std|design\s*standard|valve\s*standard|\bdesign\b)/i],
  ['testingStd', /(test(?:ing)?\s*std|test(?:ing)?\s*standard|\btest\b)/i],
  ['location', /(location|area\s*\/?\s*equipment|equipment|chamber)/i],
  ['remarks', /(remark|special\s*req|additional\s*req|notes?)/i],
];

function matchImportHeader(cellText: string): ImportField | null {
  const normalized = cellText.replace(/\s+/g, ' ').trim();
  if (!normalized || normalized.length > 90) return null;
  for (const [field, pattern] of IMPORT_HEADER_RULES) {
    if (pattern.test(normalized)) return field;
  }
  return null;
}

export function columnNumberToLetter(colNum: number): string {
  let n = Math.max(1, Math.floor(colNum));
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function parseUnitPrice(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val) && val >= 0) return val;
  const s = String(val ?? '').trim();
  if (!s || /quoted|regret|tbd|na|nil|-$/i.test(s)) return null;
  const num = Number(s.replace(/[^0-9.]/g, ''));
  return Number.isFinite(num) && num >= 0 ? num : null;
}

function cloneStyleValue<T>(value: T): T | undefined {
  if (value === undefined || value === null) return undefined;
  try {
    return JSON.parse(JSON.stringify(value)) as T;
  } catch {
    return undefined;
  }
}

export function inspectExistingQuotationBuffer(params: {
  fileName: string;
  buffer: ArrayBuffer;
  defaultCurrency?: CurrencyCode;
}): ParsedExistingQuotation {
  const lower = params.fileName.toLowerCase();
  const fileExt: 'xlsx' | 'xls' | 'csv' = lower.endsWith('.csv')
    ? 'csv'
    : lower.endsWith('.xls')
      ? 'xls'
      : 'xlsx';

  const workbook = XLSX.read(params.buffer, { type: 'array' });
  const rows: ImportedQuoteRow[] = [];
  const sheets: ImportedSheetMeta[] = [];
  const skippedSheets: string[] = [];
  const headerMetaChunks: string[] = [];

  for (const sheetName of workbook.SheetNames) {
    if (/^(summary|deviations?|notes?|terms?)$/i.test(sheetName.trim())) {
      skippedSheets.push(sheetName);
      continue;
    }

    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;

    const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: '',
      blankrows: true,
    });
    if (matrix.length < 2) {
      skippedSheets.push(sheetName);
      continue;
    }

    let bestHeaderIdx = -1;
    let bestMap = new Map<number, ImportField>();
    let bestScore = 0;

    const scanLimit = Math.min(matrix.length, 40);
    for (let r = 0; r < scanLimit; r++) {
      const row = matrix[r] || [];
      const candidate = new Map<number, ImportField>();
      const seen = new Set<ImportField>();
      let score = 0;

      for (let c = 0; c < row.length; c++) {
        const text = String(row[c] ?? '').trim();
        const field = matchImportHeader(text);
        if (field && !seen.has(field)) {
          candidate.set(c, field);
          seen.add(field);
          score += ['valveType', 'qty', 'size', 'bodyCover', 'ratingClass', 'tagNo', 'unitPrice'].includes(field)
            ? 2
            : 1;
        }
      }

      if (score > bestScore && candidate.size >= 3) {
        bestScore = score;
        bestHeaderIdx = r;
        bestMap = candidate;
      }
    }

    if (bestHeaderIdx === -1) {
      const metaText = extractKvLinesFromRows(matrix, Math.min(matrix.length, 25)).join('\n');
      if (metaText.trim()) headerMetaChunks.push(metaText);
      skippedSheets.push(sheetName);
      continue;
    }

    const metaText = extractKvLinesFromRows(matrix, bestHeaderIdx).join('\n');
    if (metaText.trim()) headerMetaChunks.push(metaText);

    const headerRow = matrix[bestHeaderIdx] || [];
    let lastColIdx = 0;
    const headers: string[] = [];
    for (let c = 0; c < headerRow.length; c++) {
      const txt = String(headerRow[c] ?? '').replace(/\s+/g, ' ').trim();
      headers.push(txt);
      if (txt) lastColIdx = c;
    }

    let existingVtiColNumber: number | null = null;
    for (const [colIdx, field] of bestMap.entries()) {
      if (field === 'vtiCode') {
        existingVtiColNumber = colIdx + 1;
        break;
      }
    }
    const lastColNumber = lastColIdx + 1;
    const targetVtiColNumber = existingVtiColNumber ?? lastColNumber + 1;

    let sheetItemCount = 0;

    for (let r = bestHeaderIdx + 1; r < matrix.length; r++) {
      const row = matrix[r] || [];
      const getRaw = (field: ImportField): unknown => {
        for (const [colIdx, f] of bestMap.entries()) {
          if (f === field) return row[colIdx];
        }
        return '';
      };
      const get = (field: ImportField): string => cleanText(getRaw(field));

      const rawType = get('valveType');
      const rawDetails = get('details');
      const rawSize = get('size');
      const rawTag = get('tagNo');
      const rawLoc = get('location');
      const rawQty = get('qty');
      const rawBody = get('bodyCover');
      const rawMaterial = get('materialCode');
      const rawExistingVti = get('vtiCode');
      const rawUnitPrice = getRaw('unitPrice');

      if (!rawType && !rawDetails && !rawSize && !rawTag && !rawLoc && !rawBody) continue;
      const firstNonEmpty = row
        .map((c) => String(c ?? '').trim())
        .find((c) => c.length > 0) || '';
      if (
        /^(total|grand\s*total|sub\s*total|sl\.?\s*no|sr\.?\s*no|notes?[:\s]|thanks?\s*&|prepared\s*by|rev\s*no)/i.test(
          firstNonEmpty
        )
      ) {
        continue;
      }

      const qtyVal = parsePositiveNumber(rawQty) || 1;
      const remarks = get('remarks');
      const detailBlob = [rawDetails, rawType, remarks].filter(Boolean).join(' | ');
      const extracted = extractSpecFieldsFromText(detailBlob);

      const family: ValveFamily = classifyValveFamily(
        `${rawType} ${rawDetails} ${rawSize} ${rawLoc}`,
        rawTag
      );

      const valveType =
        rawType ||
        rawDetails ||
        (family === 'SLUICE_GATE'
          ? 'RECTANGULAR SLUICE GATE'
          : `${family.replace('_', ' ')} VALVE`);
      const bodyCover = rawBody || extracted.bodyCover || '-';
      const sidePiece = get('sidePiece') || extracted.sidePiece || '-';
      const regret =
        /regret/i.test(String(rawUnitPrice ?? '')) ||
        isPlasticRegret(`${valveType} ${bodyCover} ${rawTag}`);

      const unitPrice = regret ? null : parseUnitPrice(rawUnitPrice);
      const baseItem: ValveLineItem = {
        id: generateId('imp'),
        srNo: rows.length + 1,
        tagNo: rawTag,
        materialCode: rawMaterial || extracted.materialCode || '',
        valveMake: get('valveMake') || (regret ? '-' : 'VTI (VALVE-TECH)'),
        family,
        valveType,
        qty: Math.round(qtyVal),
        application: get('application') || rawLoc || 'NIL',
        designStd: get('designStd') || extracted.designStd || '-',
        testingStd: get('testingStd') || extracted.testingStd || '-',
        size: rawSize || extracted.size || '-',
        ratingClass: get('ratingClass') || extracted.ratingClass || '-',
        endConnection:
          get('endConnection') ||
          extracted.endConnection ||
          (family === 'SLUICE_GATE' ? 'Wall Mounted' : '-'),
        bodyCover,
        sidePiece,
        trimPrimary: get('trimPrimary') || extracted.trimPrimary || '-',
        trimSeat: get('trimSeat') || extracted.trimSeat || '-',
        trimSecondary:
          family === 'PLUG' ? '' : get('trimSecondary') || extracted.trimSecondary || '-',
        operation:
          get('operation') ||
          extracted.operation ||
          (family === 'SLUICE_GATE' ? 'Manual / As per spec' : '-'),
        additionalRequirement:
          rawDetails && rawType && rawDetails !== rawType
            ? [rawDetails, remarks].filter(Boolean).join(' · ')
            : remarks,
        remarks,
        unitPrice,
        isRegret: regret,
        regretReason: regret ? 'REGRET / outside VTI standard scope' : undefined,
        location: rawLoc || undefined,
        waterLevelMm: parsePositiveNumber(get('waterLevelMm')),
        platformLevelMm: parsePositiveNumber(get('platformLevelMm')),
      };

      const cod = codifyLineItemFields(baseItem);
      const finalVtiCode = rawExistingVti && /^F[A-Z0-9]{29,31}$/i.test(rawExistingVti)
        ? rawExistingVti
        : cod.vtiCode;
      const finalStatus: VtiCodeStatus =
        rawExistingVti && /^F[A-Z0-9]{30}$/i.test(rawExistingVti)
          ? 'OK'
          : cod.vtiCodeStatus;

      rows.push({
        ...baseItem,
        vtiCode: finalVtiCode,
        vtiCodeStatus: finalStatus,
        vtiCodeNotes: cod.vtiCodeNotes,
        sheetName,
        excelRowNumber: r + 1,
      });
      sheetItemCount += 1;
    }

    if (sheetItemCount > 0) {
      sheets.push({
        sheetName,
        headerRowNumber: bestHeaderIdx + 1,
        lastColNumber,
        existingVtiColNumber,
        targetVtiColNumber,
        rowCount: sheetItemCount,
        headers,
      });
    } else {
      skippedSheets.push(sheetName);
    }
  }

  const combinedHeaderText = headerMetaChunks.join('\n');
  const meta = extractEmailMetadata('', combinedHeaderText);
  const vtiRefMatch = combinedHeaderText.match(/\b(VTIQB\d{4,10})\b/i);
  const today = new Date().toISOString().slice(0, 10);

  return {
    fileName: params.fileName,
    fileExt,
    originalBuffer: params.buffer,
    customerCompany: meta.customerCompany,
    customerAddress: meta.customerAddress,
    contactName: meta.contactName,
    contactEmail: meta.contactEmail,
    contactPhone: meta.contactPhone,
    quoteRef: vtiRefMatch?.[1]?.toUpperCase() || meta.suggestedQuoteRef || '',
    quoteDate: today,
    enquiryRef: meta.enquiryRef || '',
    enquiryDate: meta.enquiryDate || today,
    projectName: meta.projectName || '',
    currency: meta.suggestedCurrency || params.defaultCurrency || 'INR',
    sheets,
    skippedSheets,
    rows,
  };
}

export async function inspectExistingQuotationFile(
  file: File,
  defaultCurrency: CurrencyCode = 'INR'
): Promise<ParsedExistingQuotation> {
  const buffer = await file.arrayBuffer();
  return inspectExistingQuotationBuffer({
    fileName: file.name,
    buffer,
    defaultCurrency,
  });
}

function buildOutputFileName(originalName: string, forceXlsx: boolean): string {
  const dot = originalName.lastIndexOf('.');
  const stem = dot > 0 ? originalName.slice(0, dot) : originalName;
  const cleanStem = stem.replace(/-WITH-VTI-CODE$/i, '');
  if (forceXlsx) return `${cleanStem}-WITH-VTI-CODE.xlsx`;
  return `${cleanStem}-WITH-VTI-CODE.csv`;
}

/**
 * Generates the exact uploaded Excel workbook with VTI Code added to each item row,
 * preserving every original style, font, border, fill, formula, merged cell, image,
 * column width, row height, and print setup for .xlsx files.
 */
export async function generateOriginalExcelWithVtiCodes(
  parsed: ParsedExistingQuotation
): Promise<{ blob: Blob; fileName: string; preservedFormatting: boolean }> {
  if (parsed.fileExt === 'xlsx') {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(parsed.originalBuffer.slice(0));

    for (const sheetMeta of parsed.sheets) {
      const ws = workbook.getWorksheet(sheetMeta.sheetName);
      if (!ws) continue;

      const targetCol = sheetMeta.targetVtiColNumber;
      const refHeaderCol =
        sheetMeta.existingVtiColNumber ??
        Math.max(1, sheetMeta.lastColNumber);

      // Write header only if appending a new column (never overwrite an existing header)
      const headerRow = ws.getRow(sheetMeta.headerRowNumber);
      const headerCell = headerRow.getCell(targetCol);
      if (!sheetMeta.existingVtiColNumber) {
        const templateHeader = headerRow.getCell(refHeaderCol);
        headerCell.value = 'VTI CODE';
        if (templateHeader.font) {
          headerCell.font = cloneStyleValue(templateHeader.font) || { bold: true };
        }
        if (templateHeader.fill) {
          headerCell.fill = cloneStyleValue(templateHeader.fill)!;
        }
        if (templateHeader.border) {
          headerCell.border = cloneStyleValue(templateHeader.border)!;
        }
        if (templateHeader.alignment) {
          headerCell.alignment = {
            ...(cloneStyleValue(templateHeader.alignment) || {}),
            horizontal: 'center',
            vertical: 'middle',
          };
        }
      }

      // Ensure full 31-character VTI Code fits clearly without clipping
      const colObj = ws.getColumn(targetCol);
      if (!colObj.width || colObj.width < 36) {
        colObj.width = 36;
      }

      // Write each row's VTI Code at its exact original Excel row number
      const sheetRows = parsed.rows.filter((r) => r.sheetName === sheetMeta.sheetName);
      for (const item of sheetRows) {
        const excelRow = ws.getRow(item.excelRowNumber);
        const destCell = excelRow.getCell(targetCol);
        destCell.value = item.vtiCode || '';

        if (!sheetMeta.existingVtiColNumber) {
          const templateCell = excelRow.getCell(refHeaderCol);
          if (templateCell.font) {
            destCell.font = {
              ...(cloneStyleValue(templateCell.font) || {}),
              name: 'Consolas',
            };
          } else {
            destCell.font = { name: 'Consolas', size: 9 };
          }
          if (templateCell.fill) {
            destCell.fill = cloneStyleValue(templateCell.fill)!;
          }
          if (templateCell.border) {
            destCell.border = cloneStyleValue(templateCell.border)!;
          } else if (headerCell.border) {
            destCell.border = cloneStyleValue(headerCell.border)!;
          }
          destCell.alignment = {
            horizontal: 'left',
            vertical: 'middle',
            wrapText: false,
          };
        }
      }
    }

    const outBuffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([outBuffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    return {
      blob,
      fileName: buildOutputFileName(parsed.fileName, true),
      preservedFormatting: true,
    };
  }

  // Fallback for legacy .xls / .csv (values preserved across every original sheet & row)
  const wb = XLSX.read(parsed.originalBuffer.slice(0), { type: 'array' });
  for (const sheetMeta of parsed.sheets) {
    const ws = wb.Sheets[sheetMeta.sheetName];
    if (!ws) continue;
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, {
      header: 1,
      defval: '',
      blankrows: true,
    });
    const headerIdx = sheetMeta.headerRowNumber - 1;
    const colIdx = sheetMeta.targetVtiColNumber - 1;
    if (!matrix[headerIdx]) matrix[headerIdx] = [];
    if (!sheetMeta.existingVtiColNumber) {
      matrix[headerIdx][colIdx] = 'VTI CODE';
    }
    const sheetRows = parsed.rows.filter((r) => r.sheetName === sheetMeta.sheetName);
    for (const item of sheetRows) {
      const rIdx = item.excelRowNumber - 1;
      if (!matrix[rIdx]) matrix[rIdx] = [];
      matrix[rIdx][colIdx] = item.vtiCode || '';
    }
    wb.Sheets[sheetMeta.sheetName] = XLSX.utils.aoa_to_sheet(matrix);
  }

  if (parsed.fileExt === 'csv') {
    const firstSheet = wb.Sheets[wb.SheetNames[0]];
    const csv = XLSX.utils.sheet_to_csv(firstSheet);
    return {
      blob: new Blob([csv], { type: 'text/csv;charset=utf-8;' }),
      fileName: buildOutputFileName(parsed.fileName, false),
      preservedFormatting: false,
    };
  }

  const outArray = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return {
    blob: new Blob([outArray], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    fileName: buildOutputFileName(parsed.fileName, true),
    preservedFormatting: false,
  };
}

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function buildQuotationFromImport(params: {
  parsed: ParsedExistingQuotation;
  settings: WorkspaceSettings;
  entityId: string;
}): QuotationRecord {
  const { parsed, settings, entityId } = params;
  const today = new Date().toISOString().slice(0, 10);
  const entity = settings.entities.find((e) => e.id === entityId) || settings.entities[0];
  const baseRef = parsed.quoteRef.trim() || `VTIQB${settings.nextSequenceNumber}`;

  const items: ValveLineItem[] = parsed.rows.map((r, idx) => {
    const { sheetName: _s, excelRowNumber: _e, manualVtiOverride: _m, ...clean } = r;
    void _s;
    void _e;
    void _m;
    return {
      ...clean,
      srNo: idx + 1,
    };
  });

  const hasSluice = items.some((i) => i.family === 'SLUICE_GATE');
  const hasStd = items.some((i) => i.family !== 'SLUICE_GATE');
  const workflowType: QuotationRecord['workflowType'] =
    hasSluice && hasStd ? 'mixed' : hasSluice ? 'special_sluice_gates' : 'standard_valves';

  const hasAnyPrice = items.some((i) => i.unitPrice !== null && i.unitPrice > 0);
  const totalValue = items.reduce(
    (sum, i) => sum + (!i.isRegret && i.unitPrice ? i.unitPrice * i.qty : 0),
    0
  );

  return {
    id: generateId('quote'),
    baseRef,
    revisionNo: 0,
    quoteDate: parsed.quoteDate || today,
    status: hasAnyPrice ? 'priced' : 'draft',
    currency: parsed.currency,
    workflowType,
    executiveSummary: `Imported existing quotation (${parsed.fileName}) with ${items.length} codified line item(s).`,
    customerCompany: parsed.customerCompany,
    customerAddress: parsed.customerAddress,
    contactName: parsed.contactName,
    contactEmail: parsed.contactEmail,
    contactPhone: parsed.contactPhone,
    enquiryRef: parsed.enquiryRef,
    enquiryDate: parsed.enquiryDate || today,
    projectName: parsed.projectName,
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
        note: `Imported & reviewed from ${parsed.fileName}`,
        totalValue,
      },
    ],
    updatedAt: new Date().toISOString(),
  };
}
