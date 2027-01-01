import * as XLSX from 'xlsx';
import {
  CurrencyCode,
  PriceAnomaly,
  PriceBankEntry,
  QuotationRecord,
  ValveFamily,
  ValveLineItem,
} from '../types/vti';
import { FAMILY_META, FAMILY_ORDER, TYPO_REPLACEMENTS } from '../data/vtiDefaults';

export function generateId(prefix = 'id'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function formatCurrency(value: number | null | undefined, currency: CurrencyCode): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return '-';
  }
  if (currency === 'INR') {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 2,
      minimumFractionDigits: 0,
    }).format(value);
  }
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    maximumFractionDigits: 2,
    minimumFractionDigits: 0,
  }).format(value);
}

export function formatNumber(value: number | null | undefined, currency: CurrencyCode): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return '-';
  }
  return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function getNormalizedSpecKey(item: ValveLineItem): string {
  const norm = (v: string | undefined) => (v || '').trim().toUpperCase().replace(/\s+/g, ' ');
  const opSimple = norm(item.operation).includes('PNEUMATIC')
    ? 'PNEUMATIC'
    : norm(item.operation).includes('GEAR')
      ? 'GEAR'
      : norm(item.operation).includes('MOTOR')
        ? 'MOTORIZED'
        : norm(item.operation).includes('LEVER')
          ? 'LEVER'
          : norm(item.operation).includes('SELF')
            ? 'SELF'
            : 'HANDWHEEL';

  return [
    item.family,
    norm(item.size),
    norm(item.ratingClass),
    norm(item.bodyCover),
    norm(item.trimPrimary),
    norm(item.trimSeat),
    opSimple,
  ].join('|');
}

export function getSpecSummary(item: ValveLineItem): string {
  return [
    FAMILY_META[item.family]?.shortLabel || item.family,
    item.size,
    item.ratingClass,
    item.bodyCover,
    item.operation.length > 28 ? `${item.operation.slice(0, 28)}...` : item.operation,
  ]
    .filter(Boolean)
    .join(' · ');
}

export function detectPriceAnomalies(items: ValveLineItem[]): PriceAnomaly[] {
  const groups = new Map<string, ValveLineItem[]>();
  for (const item of items) {
    if (item.isRegret || item.unitPrice === null || item.unitPrice <= 0) continue;
    const key = getNormalizedSpecKey(item);
    const list = groups.get(key) || [];
    list.push(item);
    groups.set(key, list);
  }

  const anomalies: PriceAnomaly[] = [];
  for (const [specKey, group] of groups.entries()) {
    if (group.length < 2) continue;
    const uniquePrices = Array.from(new Set(group.map((i) => i.unitPrice as number))).sort(
      (a, b) => a - b
    );
    if (uniquePrices.length > 1) {
      anomalies.push({
        specKey,
        summary: getSpecSummary(group[0]),
        itemIds: group.map((i) => i.id),
        prices: uniquePrices,
        minPrice: uniquePrices[0],
        maxPrice: uniquePrices[uniquePrices.length - 1],
      });
    }
  }
  return anomalies;
}

export function getQuoteTotals(items: ValveLineItem[]): {
  totalQty: number;
  totalValue: number;
  pricedRows: number;
  regretRows: number;
  activeRows: number;
} {
  let totalQty = 0;
  let totalValue = 0;
  let pricedRows = 0;
  let regretRows = 0;
  let activeRows = 0;

  for (const item of items) {
    totalQty += Number(item.qty) || 0;
    if (item.isRegret) {
      regretRows += 1;
      continue;
    }
    activeRows += 1;
    if (item.unitPrice !== null && item.unitPrice >= 0) {
      pricedRows += 1;
      totalValue += (Number(item.qty) || 0) * item.unitPrice;
    }
  }

  return { totalQty, totalValue, pricedRows, regretRows, activeRows };
}

export function groupItemsByFamily(items: ValveLineItem[]): Array<{
  family: ValveFamily;
  items: ValveLineItem[];
}> {
  const result: Array<{ family: ValveFamily; items: ValveLineItem[] }> = [];
  for (const fam of FAMILY_ORDER) {
    const matched = items.filter((i) => i.family === fam);
    if (matched.length > 0) {
      result.push({ family: fam, items: matched });
    }
  }
  return result;
}

export function getFamilyQuoteRef(baseRef: string, revisionNo: number, family: ValveFamily): string {
  const revSuffix = revisionNo > 0 ? `-R${revisionNo}` : '';
  return `${baseRef}-${FAMILY_META[family].suffix}${revSuffix}`;
}

export function normalizeTextTypos(text: string): { cleaned: string; fixes: string[] } {
  let cleaned = text;
  const fixes: string[] = [];
  for (const [pattern, replacement, label] of TYPO_REPLACEMENTS) {
    if (pattern.test(cleaned)) {
      cleaned = cleaned.replace(pattern, replacement);
      fixes.push(label);
    }
    pattern.lastIndex = 0;
  }
  return { cleaned, fixes };
}

export function normalizeQuoteItems(items: ValveLineItem[]): {
  items: ValveLineItem[];
  totalFixes: number;
} {
  let totalFixes = 0;
  const next = items.map((item) => {
    const fields: Array<keyof Pick<ValveLineItem, 'valveType' | 'operation' | 'additionalRequirement' | 'remarks' | 'bodyCover' | 'trimPrimary' | 'trimSeat' | 'trimSecondary'>> = [
      'valveType',
      'operation',
      'additionalRequirement',
      'remarks',
      'bodyCover',
      'trimPrimary',
      'trimSeat',
      'trimSecondary',
    ];
    const updated = { ...item };
    for (const f of fields) {
      const val = updated[f];
      if (typeof val === 'string' && val) {
        const { cleaned, fixes } = normalizeTextTypos(val);
        if (fixes.length > 0) {
          totalFixes += fixes.length;
          updated[f] = cleaned;
        }
      }
    }
    return updated;
  });
  return { items: next, totalFixes };
}

export function buildPriceBank(quotations: QuotationRecord[]): PriceBankEntry[] {
  const entries: PriceBankEntry[] = [];
  for (const quote of quotations) {
    for (const item of quote.items) {
      if (item.isRegret || item.unitPrice === null || item.unitPrice <= 0) continue;
      entries.push({
        id: `${quote.id}:${item.id}`,
        specKey: getNormalizedSpecKey(item),
        family: item.family,
        size: item.size,
        ratingClass: item.ratingClass,
        bodyCover: item.bodyCover,
        operation: item.operation,
        tagNo: item.tagNo,
        valveType: item.valveType,
        unitPrice: item.unitPrice,
        currency: quote.currency,
        sourceRef: getFamilyQuoteRef(quote.baseRef, quote.revisionNo, item.family),
        customerCompany: quote.customerCompany,
        quotedDate: quote.quoteDate,
      });
    }
  }
  return entries;
}

export function findHistoricalMatches(
  item: ValveLineItem,
  currency: CurrencyCode,
  priceBank: PriceBankEntry[],
  excludeQuoteRef?: string
): PriceBankEntry[] {
  const specKey = getNormalizedSpecKey(item);
  return priceBank.filter(
    (entry) =>
      entry.specKey === specKey &&
      entry.currency === currency &&
      (!excludeQuoteRef || !entry.sourceRef.startsWith(excludeQuoteRef))
  );
}

export function exportQuotationToXlsx(
  quote: QuotationRecord,
  mode: 'technical' | 'techno_commercial',
  layoutMode: 'combined' | 'by_family' = 'combined'
): void {
  const wb = XLSX.utils.book_new();
  const grouped = groupItemsByFamily(quote.items);

  if (layoutMode === 'combined') {
    const totals = getQuoteTotals(quote.items);
    const quoteRef =
      quote.revisionNo > 0 ? `${quote.baseRef} Rev ${quote.revisionNo}` : quote.baseRef;

    const sheetRows: Array<Array<string | number>> = [
      ['VALVE TECH INDUSTRIES', 'Materials that Create Solutions', 'INDIA | UAE'],
      ['Quotation Reference', quoteRef, '', 'Mode', mode === 'technical' ? 'TECHNICAL BID (QUOTED)' : 'TECHNO-COMMERCIAL BID'],
      ['Customer Company', quote.customerCompany || '-', '', 'Quote Date', quote.quoteDate],
      ['Address', quote.customerAddress || '-', '', 'Enquiry Ref', quote.enquiryRef || '-'],
      ['Kind Attention', quote.contactName || '-', '', 'Enquiry Date', quote.enquiryDate],
      ['Email', quote.contactEmail || '-', '', 'Project', quote.projectName || '-'],
      ['Phone', quote.contactPhone || '-', '', 'Currency', quote.currency],
      ['Price Basis', quote.terms.priceBasis, '', 'Delivery', quote.terms.delivery],
      ['Payment Terms', quote.terms.paymentTerms, '', 'Taxes', quote.terms.taxes],
      ['Guarantee', quote.terms.guarantee, '', 'Freight', quote.terms.freightCharges],
      ['Validity', quote.terms.quoteValidity],
      [],
      [
        'SR. NO.',
        'CUSTOMER TAG NO.',
        'MATERIAL CODE',
        'VTI CODE',
        'VALVE MAKE',
        'VALVE TYPE',
        'QTY',
        'APPLICATION',
        'DESIGN STD.',
        'TESTING STD.',
        'SIZE',
        'RATING/CLASS',
        'END CONNECTION',
        'BODY',
        'SIDE PIECE / BONNET',
        'OBTURATOR (DISC/BALL/PLUG)',
        'SEAT / SEAL',
        'SHAFT / STEM',
        'OPERATION',
        'ADDITIONAL REQUIREMENT',
        `UNIT PRICE (${quote.currency})`,
        `TOTAL PRICE (${quote.currency})`,
      ],
    ];

    quote.items.forEach((item, idx) => {
      const unitVal = item.isRegret
        ? 'REGRET'
        : mode === 'technical'
          ? 'QUOTED'
          : item.unitPrice ?? '';
      const totalVal = item.isRegret
        ? 'REGRET'
        : mode === 'technical'
          ? 'QUOTED'
          : item.unitPrice !== null
            ? item.qty * item.unitPrice
            : '';

      const extraDetails = [
        item.additionalRequirement,
        item.location && item.family === 'SLUICE_GATE' ? `Loc: ${item.location}` : '',
        item.waterLevelMm ? `WL: ${item.waterLevelMm} mm` : '',
        item.platformLevelMm ? `Platform: ${item.platformLevelMm} mm` : '',
        item.remarks && !item.additionalRequirement.includes(item.remarks) ? item.remarks : '',
      ]
        .filter(Boolean)
        .join(' | ');

      sheetRows.push([
        idx + 1,
        item.tagNo,
        item.materialCode || '',
        item.vtiCode || '',
        item.valveMake,
        item.valveType,
        item.qty,
        item.application && item.application !== 'NIL'
          ? item.application
          : item.location || item.application || '-',
        item.designStd,
        item.testingStd,
        item.size,
        item.ratingClass,
        item.endConnection,
        item.bodyCover,
        item.sidePiece || '-',
        item.trimPrimary,
        item.trimSeat,
        item.family === 'PLUG' ? '-' : item.trimSecondary || '-',
        item.operation,
        extraDetails,
        unitVal,
        totalVal,
      ]);
    });

    const totalRow: Array<string | number> = new Array(22).fill('');
    totalRow[0] = 'TOTAL';
    totalRow[6] = totals.totalQty;
    totalRow[20] = `TOTAL (${quote.currency})`;
    totalRow[21] = mode === 'technical' ? 'QUOTED' : totals.totalValue;
    sheetRows.push(totalRow);

    if (quote.notes.length > 0) {
      sheetRows.push([]);
      sheetRows.push(['NOTES:']);
      quote.notes.forEach((n, i) => sheetRows.push([`${i + 1}.`, n]));
    }

    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(sheetRows), 'Quotation');

    if (quote.deviations.length > 0) {
      const devRows: Array<Array<string | number>> = [
        ['Sl. No.', 'Annexure Group', 'Document Clause', 'Page No.', 'Original Requirement', 'Proposed Deviation'],
        ...quote.deviations.map((d, i) => [
          i + 1,
          d.annexureGroup,
          d.documentClause,
          d.pageNo,
          d.originalText,
          d.proposedDeviation,
        ]),
      ];
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(devRows), 'Deviations');
    }

    const fileSuffix = mode === 'technical' ? 'TECHNICAL' : 'TECHNO-COMMERCIAL';
    XLSX.writeFile(
      wb,
      `${quote.baseRef}${quote.revisionNo > 0 ? `-R${quote.revisionNo}` : ''}-${fileSuffix}.xlsx`
    );
    return;
  }

  // Summary sheet (by_family mode)
  const summaryRows: Array<Array<string | number>> = [
    ['VALVE TECH INDUSTRIES', 'Materials that Create Solutions', 'INDIA | UAE'],
    ['Quotation Reference', `${quote.baseRef}${quote.revisionNo > 0 ? ` Rev ${quote.revisionNo}` : ''}`],
    ['Mode', mode === 'technical' ? 'TECHNICAL BID (QUOTED)' : 'TECHNO-COMMERCIAL BID'],
    ['Customer', quote.customerCompany],
    ['Contact', `${quote.contactName} (${quote.contactEmail})`],
    ['Enquiry Ref', quote.enquiryRef],
    ['Project', quote.projectName],
    ['Quote Date', quote.quoteDate],
    ['Currency', quote.currency],
    [],
    ['Family Split', 'Offer Ref', 'Line Items', 'Total Qty', `Total Value (${quote.currency})`],
  ];

  let grandQty = 0;
  let grandVal = 0;
  for (const g of grouped) {
    const t = getQuoteTotals(g.items);
    grandQty += t.totalQty;
    grandVal += t.totalValue;
    summaryRows.push([
      FAMILY_META[g.family].label,
      getFamilyQuoteRef(quote.baseRef, quote.revisionNo, g.family),
      g.items.length,
      t.totalQty,
      mode === 'technical' ? 'QUOTED' : t.totalValue,
    ]);
  }
  summaryRows.push([
    'GRAND TOTAL',
    '',
    quote.items.length,
    grandQty,
    mode === 'technical' ? 'QUOTED' : grandVal,
  ]);

  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Summary');

  // Family sheets
  for (const g of grouped) {
    const meta = FAMILY_META[g.family];
    const isSluice = g.family === 'SLUICE_GATE';
    const headers = isSluice
      ? [
          'SR. NO.',
          'CUSTOMER TAG NO.',
          'MATERIAL CODE',
          'VTI CODE',
          'EQUIPMENT TYPE',
          'SIZE (W x H mm)',
          'QTY',
          'LOCATION',
          'WATER LEVEL (mm)',
          'PLATFORM HEIGHT (mm)',
          'MOC / SPEC',
          'OPERATION',
          'REMARKS',
          `UNIT PRICE (${quote.currency})`,
          `TOTAL PRICE (${quote.currency})`,
        ]
      : [
          'SR. NO.',
          'CUSTOMER TAG NO.',
          'MATERIAL CODE',
          'VTI CODE',
          'VALVE MAKE',
          'VALVE TYPE',
          'QTY',
          'APPLICATION',
          'DESIGN STD.',
          'TESTING STD.',
          'SIZE',
          'RATING/CLASS',
          'END CONNECTION',
          meta.bodyLabel,
          meta.trimPrimaryLabel,
          meta.trimSeatLabel,
          ...(meta.trimSecondaryLabel ? [meta.trimSecondaryLabel] : []),
          'OPERATION',
          'ADDITIONAL REQUIREMENT',
          `UNIT PRICE (${quote.currency})`,
          `TOTAL PRICE (${quote.currency})`,
        ];

    const rows: Array<Array<string | number>> = [headers];
    g.items.forEach((item, idx) => {
      const unitVal = item.isRegret
        ? 'REGRET'
        : mode === 'technical'
          ? 'QUOTED'
          : item.unitPrice ?? '';
      const totalVal = item.isRegret
        ? 'REGRET'
        : mode === 'technical'
          ? 'QUOTED'
          : item.unitPrice !== null
            ? item.qty * item.unitPrice
            : '';

      if (isSluice) {
        rows.push([
          idx + 1,
          item.tagNo,
          item.materialCode || '',
          item.vtiCode || '',
          item.valveType,
          item.size,
          item.qty,
          item.location || '',
          item.waterLevelMm ?? '',
          item.platformLevelMm ?? '',
          item.bodyCover,
          item.operation,
          item.additionalRequirement,
          unitVal,
          totalVal,
        ]);
      } else {
        rows.push([
          idx + 1,
          item.tagNo,
          item.materialCode || '',
          item.vtiCode || '',
          item.valveMake,
          item.valveType,
          item.qty,
          item.application,
          item.designStd,
          item.testingStd,
          item.size,
          item.ratingClass,
          item.endConnection,
          item.bodyCover,
          item.trimPrimary,
          item.trimSeat,
          ...(meta.trimSecondaryLabel ? [item.trimSecondary] : []),
          item.operation,
          [item.additionalRequirement, item.remarks].filter(Boolean).join(' | '),
          unitVal,
          totalVal,
        ]);
      }
    });

    const t = getQuoteTotals(g.items);
    const totalRow = new Array(headers.length).fill('');
    totalRow[0] = 'TOTAL';
    totalRow[6] = t.totalQty;
    totalRow[headers.length - 1] = mode === 'technical' ? 'QUOTED' : t.totalValue;
    rows.push(totalRow);

    const ws = XLSX.utils.aoa_to_sheet(rows);
    const sheetName = `${meta.suffix}-${meta.shortLabel}`.slice(0, 31);
    XLSX.utils.book_append_sheet(wb, ws, sheetName);
  }

  // Deviations sheet
  if (quote.deviations.length > 0) {
    const devRows: Array<Array<string | number>> = [
      ['Sl. No.', 'Annexure Group', 'Document Clause', 'Page No.', 'Original Requirement', 'Proposed Deviation'],
      ...quote.deviations.map((d, i) => [
        i + 1,
        d.annexureGroup,
        d.documentClause,
        d.pageNo,
        d.originalText,
        d.proposedDeviation,
      ]),
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(devRows), 'Deviations');
  }

  const fileSuffix = mode === 'technical' ? 'TECHNICAL' : 'TECHNO-COMMERCIAL';
  XLSX.writeFile(
    wb,
    `${quote.baseRef}${quote.revisionNo > 0 ? `-R${quote.revisionNo}` : ''}-${fileSuffix}.xlsx`
  );
}

export function exportFamilyCsv(
  quote: QuotationRecord,
  family: ValveFamily,
  mode: 'technical' | 'techno_commercial'
): void {
  const items = quote.items.filter((i) => i.family === family);
  const meta = FAMILY_META[family];
  const headers = [
    'SR NO',
    'CUSTOMER TAG NO',
    'MATERIAL CODE',
    'VTI CODE',
    'VALVE MAKE',
    'VALVE TYPE',
    'QTY',
    'SIZE',
    'RATING',
    'END CONNECTION',
    meta.bodyLabel,
    meta.trimPrimaryLabel,
    meta.trimSeatLabel,
    ...(meta.trimSecondaryLabel ? [meta.trimSecondaryLabel] : []),
    'OPERATION',
    'ADDITIONAL REQUIREMENT',
    `UNIT PRICE (${quote.currency})`,
    `TOTAL PRICE (${quote.currency})`,
  ];

  const escapeCsv = (val: string | number | null | undefined) => {
    const s = val === null || val === undefined ? '' : String(val);
    return `"${s.replace(/"/g, '""')}"`;
  };

  const lines = [
    headers.map(escapeCsv).join(','),
    ...items.map((item, i) => {
      const unit = item.isRegret ? 'REGRET' : mode === 'technical' ? 'QUOTED' : item.unitPrice ?? '';
      const total = item.isRegret
        ? 'REGRET'
        : mode === 'technical'
          ? 'QUOTED'
          : item.unitPrice !== null
            ? item.qty * item.unitPrice
            : '';
      return [
        i + 1,
        item.tagNo,
        item.materialCode || '',
        item.vtiCode || '',
        item.valveMake,
        item.valveType,
        item.qty,
        item.size,
        item.ratingClass,
        item.endConnection,
        item.bodyCover,
        item.trimPrimary,
        item.trimSeat,
        ...(meta.trimSecondaryLabel ? [item.trimSecondary] : []),
        item.operation,
        item.additionalRequirement,
        unit,
        total,
      ]
        .map(escapeCsv)
        .join(',');
    }),
  ];

  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${getFamilyQuoteRef(quote.baseRef, quote.revisionNo, family)}-${mode}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function readSpreadsheetAsText(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const parts: string[] = [];
  for (const sheetName of wb.SheetNames) {
    const sheet = wb.Sheets[sheetName];
    const csv = XLSX.utils.sheet_to_csv(sheet);
    if (csv.trim()) {
      parts.push(`=== SHEET: ${sheetName} ===\n${csv}`);
    }
  }
  return parts.join('\n\n');
}

export async function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      if (typeof result !== 'string') {
        reject(new Error('Failed to read file.'));
        return;
      }
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsDataURL(file);
  });
}
