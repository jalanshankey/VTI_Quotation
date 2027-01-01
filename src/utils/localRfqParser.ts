import * as XLSX from 'xlsx';
import {
  ChecklistItem,
  CommercialTerms,
  ComplianceRiskItem,
  CurrencyCode,
  DeviationRow,
  DiscrepancyItem,
  MissingDocItem,
  ValveFamily,
} from '../types/vti';
import { TYPO_REPLACEMENTS, decodeVtiTag } from '../data/vtiDefaults';
import { codifyLineItemFields, VtiCodeStatus } from './vtiCodifier';

export interface LocalParsedItem {
  tagNo: string;
  materialCode?: string;
  vtiCode?: string;
  vtiCodeStatus?: VtiCodeStatus;
  vtiCodeNotes?: string;
  family: ValveFamily;
  valveType: string;
  qty: number;
  application: string;
  designStd: string;
  testingStd: string;
  size: string;
  ratingClass: string;
  endConnection: string;
  bodyCover: string;
  sidePiece?: string;
  trimPrimary: string;
  trimSeat: string;
  trimSecondary: string;
  operation: string;
  additionalRequirement: string;
  remarks: string;
  isRegret: boolean;
  regretReason?: string;
  location?: string;
  waterLevelMm?: number;
  platformLevelMm?: number;
}

export interface LocalRfqAnalysisResult {
  customerCompany: string;
  customerAddress: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  enquiryRef: string;
  enquiryDate: string;
  projectName: string;
  suggestedQuoteRef: string;
  workflowType: 'standard_valves' | 'special_sluice_gates' | 'mixed';
  isRevision: boolean;
  previousOfferRef: string;
  revisionNo: number;
  revisionReason: string;
  executiveSummary: string;
  suggestedCurrency: CurrencyCode;
  items: LocalParsedItem[];
  missingDocuments: Array<{
    documentName: string;
    referencedIn: string;
    impact: string;
  }>;
  documentDiscrepancies: Array<{
    issue: string;
    sourceA: string;
    sourceB: string;
    recommendation: string;
  }>;
  complianceRisks: Array<{
    clause: string;
    requirement: string;
    vtiDefault: string;
    severity: 'high' | 'medium' | 'low';
    actionNeeded: string;
  }>;
  deviations: Array<{
    annexureGroup: string;
    documentClause: string;
    pageNo: string;
    originalText: string;
    proposedDeviation: string;
  }>;
  submissionChecklist: Array<{
    item: string;
    requiresSignStamp: boolean;
  }>;
  skippedBinaryFiles: string[];
}

export function cleanText(input: unknown): string {
  let out = String(input ?? '').replace(/\s+/g, ' ').trim();
  for (const [pattern, replacement] of TYPO_REPLACEMENTS) {
    out = out.replace(pattern, replacement);
  }
  return out;
}

export function parsePositiveNumber(input: unknown): number | undefined {
  const cleaned = String(input ?? '').replace(/,/g, '').match(/\d+(?:\.\d+)?/);
  if (!cleaned) return undefined;
  const num = Number(cleaned[0]);
  return Number.isFinite(num) && num > 0 ? num : undefined;
}

export function classifyValveFamily(rawText: string, tagNo = ''): ValveFamily {
  const text = `${rawText} ${tagNo}`.toLowerCase();
  if (/sluice\s*gate|penstock|channel\s*gate|wall\s*mounted\s*gate|\bw\s*x\s*h\b/.test(text)) {
    return 'SLUICE_GATE';
  }
  if (/butterfly|\bbfv\b|wafer\s*valve|triple\s*offset|double\s*offset/.test(text)) {
    return 'BFV';
  }
  if (/\bball\s*valve\b|\bball\b|floating\s*ball|trunnion\s*ball|iso\s*17292/.test(text)) {
    return 'BALL';
  }
  if (/\bcheck\b|\bnrv\b|non[\s-]*return|swing\s*check|dual\s*plate|lift\s*check|bs\s*1868/.test(text)) {
    return 'CHECK';
  }
  if (/\bglobe\b|bellows\s*seal|bs\s*1873/.test(text)) {
    return 'GLOBE';
  }
  if (/\bplug\s*valve\b|\bplug\b|api\s*599|sleeved\s*plug/.test(text)) {
    return 'PLUG';
  }
  if (/\bgate\b|sluice\s*valve|api\s*600|api\s*602|is\s*14846/.test(text)) {
    return 'GATE';
  }
  const decoded = decodeVtiTag(tagNo);
  if (decoded) {
    if (decoded.startsWith('Butterfly')) return 'BFV';
    if (decoded.startsWith('Ball')) return 'BALL';
    if (decoded.startsWith('Check')) return 'CHECK';
    if (decoded.startsWith('Globe')) return 'GLOBE';
    if (decoded.startsWith('Plug')) return 'PLUG';
    if (decoded.startsWith('Gate')) return 'GATE';
  }
  return 'GATE';
}

export function isPlasticRegret(text: string): boolean {
  return /\b(cpvc|upvc|pvc|pvdf|pp\s*lined|polypropylene)\b/i.test(text) && !/lining|lined\s+diaphragm/i.test(text)
    ? true
    : /\b(cpvc|upvc|pvc)\b/i.test(text);
}

type CanonicalField =
  | 'tagNo'
  | 'materialCode'
  | 'valveType'
  | 'details'
  | 'qty'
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
  | 'leakageClass'
  | 'location'
  | 'waterLevelMm'
  | 'platformLevelMm'
  | 'ibr'
  | 'fireSafe'
  | 'hazardous'
  | 'companionFlange'
  | 'fasteners'
  | 'gasket'
  | 'remarks';

const HEADER_RULES: Array<[CanonicalField, RegExp]> = [
  ['materialCode', /\b(material\s*code|mat\.?\s*code|matl\.?\s*code|item\s*code|sap\s*code|stock\s*code|part\s*code|sku|customer\s*code|erp\s*code|code\s*no)\b/i],
  ['tagNo', /\b(customer\s*tag(?:\s*no\.?)?|tag\s*no\.?|valve\s*tag|\btag\b|pid\s*no|ga\s*no)\b/i],
  ['valveType', /(type\s*of\s*valve|valve\s*type|item\s*desc|description|particulars|nomenclature|speci?fication|short\s*text)/i],
  ['details', /\b(details?|item\s*details?|spec\s*details?|technical\s*details?|long\s*text|valve\s*details?)\b/i],
  ['qty', /\b(qty|quantity|nos|reqd|required\s*qty)\b/i],
  ['waterLevelMm', /(water\s*level|head\s*level)/i],
  ['platformLevelMm', /(platform|operating\s*level)/i],
  ['size', /\b(size|dn|nb|w\s*x\s*h|nominal\s*size|diameter)\b/i],
  ['ratingClass', /(pressure\s*class|class\s*rating|\brating\b|\bclass\b|\bpn\b)/i],
  ['endConnection', /(end\s*conn|end\s*type|\bends?\b)/i],
  ['sidePiece', /(side\s*pi?e?ce|end\s*pi?e?ce|end\s*cover|moc\s*of\s*bonnet|\bbonnet\b|body\s*cover|\bcover\b)/i],
  ['bodyCover', /(moc\s*of\s*body|body\s*moc|body\s*material|body\s*casing|\bcasing\b|\bbody\b|\bm\.?o\.?c\.?\b)/i],
  ['trimPrimary', /(obturator|moc\s*of\s*disc|closure\s*member|\bdis[ck]\b|\bwedge\b|\bball\b|\bplug\b|\bvane\b|flapper|diaphragm|\btrim\b)/i],
  ['trimSeat', /(moc\s*of\s*seat|body\s*seat|seat\s*ring|soft\s*seat|\bseat\b|\bseal\b|\bliner\b|\blining\b)/i],
  ['trimSecondary', /(moc\s*of\s*stem|\bshaft\b|\bstem\b|\bspindle\b|hinge)/i],
  ['operation', /(actuation|operation|operator|actuator|drive|lever\s*\/\s*gear)/i],
  ['application', /(service\s*media|service|media|fluid|application)/i],
  ['designStd', /(design\s*std|design\s*standard|valve\s*standard)/i],
  ['testingStd', /(test(?:ing)?\s*std|test(?:ing)?\s*standard)/i],
  ['leakageClass', /(leakage\s*class|face\s*to\s*face)/i],
  ['location', /(location|area\s*\/?\s*equipment|equipment|chamber)/i],
  ['ibr', /\bibr\b/i],
  ['fireSafe', /fire\s*safe/i],
  ['hazardous', /hazardous/i],
  ['companionFlange', /companion\s*flange(?!\s*(?:fastener|gasket))/i],
  ['fasteners', /(fastener|bolts?|nuts?)/i],
  ['gasket', /gasket/i],
  ['remarks', /(remark|special\s*req|additional\s*req|notes?)/i],
];

function isEmptySpec(val: string | undefined): boolean {
  if (!val) return true;
  const t = val.trim();
  return !t || t === '-' || t === '—' || /^(n\/?a|nil|tbd|refer\s*spec)$/i.test(t);
}

function cleanExtractedSpec(val: string): string {
  return val
    .replace(/^[\s:=-]+/, '')
    .replace(/[\s,;/|.-]+$/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
}

export interface ExtractedSpecFields {
  materialCode?: string;
  bodyCover?: string;
  sidePiece?: string;
  trimPrimary?: string;
  trimSeat?: string;
  trimSecondary?: string;
  operation?: string;
  size?: string;
  ratingClass?: string;
  endConnection?: string;
  designStd?: string;
  testingStd?: string;
}

const STOP_LABEL =
  '(?:material\\s*code|matl?\\.?\\s*code|item\\s*code|sap\\s*code|stock\\s*code|part\\s*code|sku|erp\\s*code|body|side\\s*pi?e?ce|end\\s*pi?e?ce|bonnet|cover|obturator|dis[ck]|ball|wedge|plug|trim|seat|seal|liner|shaft|stem|spindle|operation|actuation|actuator|operator|drive|size|dn|nb|class|rating|pn|end\\s*conn(?:ection)?|ends?|design(?:\\s*std)?|test(?:ing)?(?:\\s*std)?|service|media|application|qty|remarks?|notes?|fasteners?|gasket|flange|ibr|fire\\s*safe)';

function matchLabeledSpec(text: string, labelPattern: string): string {
  const re = new RegExp(
    `(?:^|[,;|\\n\\r/]|\\s{2,})\\s*(?:${labelPattern})\\s*[:=–—-]\\s*([^,;|\\n\\r]+?)(?=\\s*(?:[,;|\\n\\r]|\\b${STOP_LABEL}\\s*[:=–—-]|$))`,
    'i'
  );
  const hit = text.match(re);
  if (hit?.[1]) {
    const cleaned = cleanExtractedSpec(hit[1]);
    if (cleaned && !/^(yes|no|na|n\/a|-)$/i.test(cleaned)) return cleaned;
  }
  // Secondary match allowing inline label even without leading delimiter (e.g. "BALL VALVE BODY: WCB")
  const inlineRe = new RegExp(
    `\\b(?:${labelPattern})\\s*[:=–—-]\\s*([^,;|\\n\\r]+?)(?=\\s*(?:[,;|\\n\\r]|\\b${STOP_LABEL}\\s*[:=–—-]|$))`,
    'i'
  );
  const hit2 = text.match(inlineRe);
  if (hit2?.[1]) {
    const cleaned = cleanExtractedSpec(hit2[1]);
    if (cleaned && !/^(yes|no|na|n\/a|-)$/i.test(cleaned)) return cleaned;
  }
  return '';
}

function matchUnlabeledToken(text: string, pattern: RegExp): string {
  const m = text.match(pattern);
  return m?.[0] ? cleanExtractedSpec(m[0]) : '';
}

/**
 * Decomposes a free-text valve description / details cell into structured columns:
 * Body, Side Piece / Bonnet, Obturator (Disc/Ball/Wedge/Plug), Seat, Shaft / Stem, Operation, etc.
 */
export function extractSpecFieldsFromText(rawText: string): ExtractedSpecFields {
  if (!rawText || !rawText.trim()) return {};
  const text = rawText.replace(/\r/g, '\n');
  const out: ExtractedSpecFields = {};

  // 1) Labeled extraction (highest accuracy)
  const materialCode = matchLabeledSpec(
    text,
    'material\\s*code|matl?\\.?\\s*code|item\\s*code|sap\\s*code|stock\\s*code|part\\s*code|sku|erp\\s*code'
  );
  const body = matchLabeledSpec(text, 'body\\s*(?:moc|material|casing)?|moc\\s*of\\s*body|casing');
  const sidePiece = matchLabeledSpec(
    text,
    'side\\s*pi?e?ce(?:\\s*moc)?|end\\s*pi?e?ce(?:\\s*moc)?|end\\s*cover|body\\s*cover|bonnet(?:\\s*moc)?|cover'
  );
  const obturator = matchLabeledSpec(
    text,
    'obturator(?:\\s*moc)?|moc\\s*of\\s*(?:disc|ball|wedge|plug|obturator)|closure\\s*member|dis[ck]|ball|wedge|plug|vane|trim'
  );
  const seat = matchLabeledSpec(
    text,
    'body\\s*seat|seat\\s*(?:ring|moc|material)?|moc\\s*of\\s*seat|seal(?:\\s*moc)?|liner|lining'
  );
  const shaft = matchLabeledSpec(
    text,
    'shaft(?:\\s*moc)?|stem(?:\\s*moc)?|spindle(?:\\s*moc)?|moc\\s*of\\s*(?:stem|shaft|spindle)'
  );
  const operation = matchLabeledSpec(
    text,
    'operation|actuation|actuator|operator|drive|operated\\s*by'
  );
  const size = matchLabeledSpec(text, 'size|dn|nb|nominal\\s*size');
  const ratingClass = matchLabeledSpec(text, 'pressure\\s*class|class\\s*rating|rating|class|pn');
  const endConn = matchLabeledSpec(text, 'end\\s*conn(?:ection)?|end\\s*type|ends');
  const designStd = matchLabeledSpec(text, 'design\\s*(?:std|standard)|valve\\s*std');
  const testingStd = matchLabeledSpec(text, 'test(?:ing)?\\s*(?:std|standard)');

  if (materialCode) out.materialCode = materialCode;
  if (body) out.bodyCover = body;
  if (sidePiece) out.sidePiece = sidePiece;
  if (obturator) out.trimPrimary = obturator;
  if (seat) out.trimSeat = seat;
  if (shaft) out.trimSecondary = shaft;
  if (operation) out.operation = operation;
  if (size) out.size = size;
  if (ratingClass) out.ratingClass = ratingClass;
  if (endConn) out.endConnection = endConn;
  if (designStd) out.designStd = designStd;
  if (testingStd) out.testingStd = testingStd;

  // 2) Smart fallback for compact unlabeled specs (e.g. "BALL VALVE 50MM 150# WCB / SS316 / PTFE / GEAR OPERATED")
  if (!out.bodyCover) {
    const bodyToken = matchUnlabeledToken(
      text,
      /\b(?:ASTM\s+A\d{3}\s+(?:GR\.?\s*)?(?:WCB|WC6|WC9|LCB|CF8M?|CF3M?|CN7M|CA15|F316L?|F304L?|F11|F22|A105)|(?:IS\s*210\s*)?FG\s*260|SG\s*IRON|DUCTILE\s*IRON|CAST\s*IRON|CAST\s*STEEL|GGG\s*40|WCB|CF8M|CF8|CF3M|A105|LCB|SS\s*316L?|SS\s*304L?|CI\s*BODY|DI\s*BODY)\b/i
    );
    if (bodyToken) out.bodyCover = bodyToken;
  }

  if (!out.trimSeat) {
    const seatToken = matchUnlabeledToken(
      text,
      /\b(?:R-?PTFE|PTFE|EPDM|VITON|FKM|NBR|NITRILE|NEOPRENE|STELLITED?|STELLITE\s*6|METAL\s*SEAT(?:ED)?|PEEK|RTFE|DEVLON|NYLON|BUNA[\s-]*N|HYPALON)\b(?:\s*SEAT)?/i
    );
    if (seatToken) out.trimSeat = seatToken;
  }

  if (!out.operation) {
    const opToken = matchUnlabeledToken(
      text,
      /\b(?:PNEUMATIC(?:ALLY)?\s*(?:ACTUATED|OPERATED|CYLINDER)?|ELECTRIC(?:ALLY)?\s*(?:ACTUATED|OPERATED)|MOTORIZED|MOTORISED|MOV|GEAR\s*(?:BOX|OPERATED)?|WORM\s*GEAR|BEVEL\s*GEAR|HAND[\s-]*WHEEL(?:\s*OPERATED)?|LEVER(?:\s*OPERATED)?|WRENCH(?:\s*OPERATED)?|CHAIN\s*WHEEL|HYDRAULIC(?:ALLY)?\s*(?:ACTUATED|OPERATED)|SELF[\s-]*ACTING|HEADSTOCK)\b/i
    );
    if (opToken) out.operation = opToken;
  }

  if (!out.ratingClass) {
    const classToken = matchUnlabeledToken(
      text,
      /\b(?:(?:CLASS|CL\.?)\s*(?:150|300|600|800|900|1500|2500)#?|(?:150|300|600|800|900|1500|2500)#|PN\s*(?:6|10|16|20|25|40|63|100))\b/i
    );
    if (classToken) out.ratingClass = classToken;
  }

  if (!out.size) {
    const sizeToken = matchUnlabeledToken(
      text,
      /\b(?:DN\s*\d{2,4}|NB\s*\d{2,4}|\d{1,4}\s*MM|\d{1,2}(?:\.\d+)?\s*(?:"|INCH))\b/i
    );
    if (sizeToken) out.size = sizeToken;
  }

  if (!out.endConnection) {
    const endToken = matchUnlabeledToken(
      text,
      /\b(?:FLANGED(?:\s+END)?(?:\s+ASME\s+B16\.\d+(?:\s+RF|\s+FF|\s+RTJ)?)?|WAFER|LUG(?:GED)?|DOUBLE\s*FLANGED|BUTT\s*WELD|SOCKET\s*WELD|SCREWED|NPT|BSP|TRI[\s-]*CLAMP|BW|SW|RF|FF)\b/i
    );
    if (endToken) out.endConnection = endToken;
  }

  if (!out.designStd) {
    const stdToken = matchUnlabeledToken(
      text,
      /\b(?:API\s*600|API\s*602|API\s*603|API\s*609|API\s*6D|API\s*599|ISO\s*17292|BS\s*1868|BS\s*1873|BS\s*5351|EN\s*593|AWWA\s*C504|IS\s*14846|IS\s*13095|IS\s*5312|MSS\s*SP[\s-]*81)\b/i
    );
    if (stdToken) out.designStd = stdToken;
  }

  if (!out.testingStd) {
    const testToken = matchUnlabeledToken(
      text,
      /\b(?:API\s*598|EN\s*12266(?:-\d)?|ISO\s*5208|BS\s*6755)\b/i
    );
    if (testToken) out.testingStd = testToken;
  }

  return out;
}

/**
 * Re-parses existing quotation line items to populate empty Body, Side Piece, Obturator, Seat,
 * Shaft, Operation, Size, Class, End Connection, and Standards fields from Details/Description text.
 */
export function autoSegregateItemsFromDetails<
  T extends {
    materialCode?: string;
    valveType: string;
    family: ValveFamily;
    size: string;
    ratingClass: string;
    endConnection: string;
    designStd: string;
    testingStd: string;
    bodyCover: string;
    sidePiece?: string;
    trimPrimary: string;
    trimSeat: string;
    trimSecondary: string;
    operation: string;
    additionalRequirement: string;
    remarks?: string;
  },
>(items: T[]): { items: T[]; updatedRows: number } {
  let updatedRows = 0;

  const next = items.map((item) => {
    const combined = [item.valveType, item.additionalRequirement, item.remarks]
      .filter(Boolean)
      .join(' | ');
    const parsed = extractSpecFieldsFromText(combined);
    let changed = false;
    const copy = { ...item };

    const applyIfEmpty = (
      key: keyof ExtractedSpecFields,
      val: string | undefined
    ) => {
      if (!val) return;
      const current = copy[key];
      if (isEmptySpec(current)) {
        (copy as Record<string, unknown>)[key] = val;
        changed = true;
      }
    };

    applyIfEmpty('materialCode', parsed.materialCode);
    applyIfEmpty('bodyCover', parsed.bodyCover);
    applyIfEmpty('sidePiece', parsed.sidePiece);
    applyIfEmpty('trimPrimary', parsed.trimPrimary);
    applyIfEmpty('trimSeat', parsed.trimSeat);
    if (copy.family !== 'PLUG') {
      applyIfEmpty('trimSecondary', parsed.trimSecondary);
    }
    applyIfEmpty('operation', parsed.operation);
    applyIfEmpty('size', parsed.size);
    applyIfEmpty('ratingClass', parsed.ratingClass);
    applyIfEmpty('endConnection', parsed.endConnection);
    applyIfEmpty('designStd', parsed.designStd);
    applyIfEmpty('testingStd', parsed.testingStd);

    if (changed) updatedRows += 1;
    return copy;
  });

  return { items: next, updatedRows };
}

function matchHeaderCell(cell: string): CanonicalField | null {
  const normalized = cell.replace(/\s+/g, ' ').trim();
  if (!normalized || normalized.length > 90) return null;
  for (const [field, pattern] of HEADER_RULES) {
    if (pattern.test(normalized)) return field;
  }
  return null;
}

export function extractKvLinesFromRows(rows: unknown[][], endRowIdx: number): string[] {
  const kvLines: string[] = [];
  const limit = Math.min(rows.length, Math.max(0, endRowIdx));
  for (let r = 0; r < limit; r++) {
    const rawCells = (rows[r] || [])
      .map((c) => String(c ?? '').replace(/\s+/g, ' ').trim())
      .filter((c) => c.length > 0);
    if (rawCells.length === 0) continue;
    if (rawCells.length >= 2) {
      // Pair adjacent label/value cells when a header block uses multiple columns
      for (let i = 0; i < rawCells.length; i++) {
        const cell = rawCells[i];
        const next = rawCells[i + 1];
        const trimmedCell = cell.trim();
        if (trimmedCell.endsWith(':') && next && trimmedCell.length <= 45) {
          kvLines.push(`${trimmedCell} ${next}`);
          i += 1;
        } else if (cell.includes(':') && cell.length < 160 && !trimmedCell.endsWith(':')) {
          kvLines.push(cell);
        } else if (
          next &&
          cell.length <= 40 &&
          /company|client|customer|m\/s|address|location|site|plant|works|consignee|attn|attention|contact|email|e-?mail|phone|mobile|mob|tel|rfq|enquir|inquir|tender|pr\s*no|indent|ref|date|project|job|package|subject|sub\b|currency/i.test(
            cell
          )
        ) {
          kvLines.push(`${cell.replace(/[:\s]+$/, '')}: ${next}`);
          i += 1;
        }
      }
      if (rawCells.length <= 4) {
        const joined = rawCells.join(' ');
        if (joined.length < 200) kvLines.push(joined);
      }
    } else if (rawCells[0].length < 200) {
      kvLines.push(rawCells[0]);
    }
  }
  return kvLines;
}

function parseRowsAsItems(rows: unknown[][]): { items: LocalParsedItem[]; headerText: string } {
  if (rows.length < 2) {
    const headerText = extractKvLinesFromRows(rows, rows.length).join('\n');
    return { items: [], headerText };
  }

  let bestHeaderIdx = -1;
  let bestMap = new Map<number, CanonicalField>();
  let bestScore = 0;

  const scanLimit = Math.min(rows.length, 30);
  for (let r = 0; r < scanLimit; r++) {
    const row = rows[r] || [];
    const candidate = new Map<number, CanonicalField>();
    const seenFields = new Set<CanonicalField>();
    let score = 0;

    for (let c = 0; c < row.length; c++) {
      const text = String(row[c] ?? '').trim();
      const field = matchHeaderCell(text);
      if (field && !seenFields.has(field)) {
        candidate.set(c, field);
        seenFields.add(field);
        score += ['valveType', 'qty', 'size', 'bodyCover', 'ratingClass', 'tagNo'].includes(field)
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

  if (bestHeaderIdx === -1 || bestMap.size < 2) {
    return {
      items: [],
      headerText: extractKvLinesFromRows(rows, Math.min(rows.length, 25)).join('\n'),
    };
  }

  const headerText = extractKvLinesFromRows(rows, bestHeaderIdx).join('\n');

  const items: LocalParsedItem[] = [];
  for (let r = bestHeaderIdx + 1; r < rows.length; r++) {
    const row = rows[r] || [];
    const get = (field: CanonicalField): string => {
      for (const [colIdx, f] of bestMap.entries()) {
        if (f === field) return cleanText(row[colIdx]);
      }
      return '';
    };

    const rawType = get('valveType');
    const rawDetails = get('details');
    const rawSize = get('size');
    const rawTag = get('tagNo');
    const rawLoc = get('location');
    const rawQtyStr = get('qty');

    // Skip empty/footer/total rows
    if (!rawType && !rawDetails && !rawSize && !rawTag && !rawLoc) continue;
    const joined = `${rawTag} ${rawType} ${rawDetails}`.toLowerCase();
    if (/^(total|grand\s*total|sl\.?\s*no|sr\.?\s*no|note[:\s])/i.test(joined.trim())) continue;

    const qty = parsePositiveNumber(rawQtyStr) || 1;
    const remarks = get('remarks');
    const detailBlob = [rawDetails, rawType, remarks].filter(Boolean).join(' | ');
    const extracted = extractSpecFieldsFromText(detailBlob);

    const family = classifyValveFamily(`${rawType} ${rawDetails} ${rawSize} ${rawLoc}`, rawTag);
    const bodyBase = get('bodyCover') || extracted.bodyCover || '';
    const sidePieceVal = get('sidePiece') || extracted.sidePiece || '';
    const bodyCover = bodyBase || '-';
    const sidePiece = sidePieceVal || '-';

    const extraParts: string[] = [];
    const ibr = get('ibr');
    const fireSafe = get('fireSafe');
    const hazardous = get('hazardous');
    const compFlange = get('companionFlange');
    const fasteners = get('fasteners');
    const gasket = get('gasket');
    const leakage = get('leakageClass');

    if (rawDetails && rawType && rawDetails !== rawType) extraParts.push(rawDetails);
    if (ibr && !/^no|non[\s-]*ibr|na|-$/i.test(ibr)) extraParts.push(`IBR: ${ibr}`);
    if (fireSafe && !/^no|na|-$/i.test(fireSafe)) extraParts.push(`Fire Safe: ${fireSafe}`);
    if (hazardous && !/^no|na|-$/i.test(hazardous)) extraParts.push(`Hazardous: ${hazardous}`);
    if (compFlange && !/^no|na|-$/i.test(compFlange)) extraParts.push(`Comp. Flange: ${compFlange}`);
    if (fasteners && !/^no|na|-$/i.test(fasteners)) extraParts.push(`Fasteners: ${fasteners}`);
    if (gasket && !/^no|na|-$/i.test(gasket)) extraParts.push(`Gasket: ${gasket}`);
    if (leakage && !/^na|-$/i.test(leakage)) extraParts.push(leakage);
    if (remarks && !/^na|-$/i.test(remarks)) extraParts.push(remarks);

    const valveType =
      rawType ||
      rawDetails ||
      (family === 'SLUICE_GATE'
        ? 'RECTANGULAR SLUICE GATE'
        : `${family.replace('_', ' ')} VALVE`);
    const regret = isPlasticRegret(`${valveType} ${bodyCover} ${rawTag}`);

    const rawMaterialCode = get('materialCode') || extracted.materialCode || '';
    const candidateItem: LocalParsedItem = {
      tagNo: rawTag,
      materialCode: rawMaterialCode,
      family,
      valveType,
      qty: Math.round(qty),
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
      trimSecondary: family === 'PLUG' ? '' : get('trimSecondary') || extracted.trimSecondary || '-',
      operation:
        get('operation') ||
        extracted.operation ||
        (family === 'SLUICE_GATE' ? 'Manual / As per spec' : '-'),
      additionalRequirement: extraParts.join(' · '),
      remarks,
      isRegret: regret,
      regretReason: regret ? 'CPVC / plastic valve outside VTI standard metallic scope' : undefined,
      location: rawLoc || undefined,
      waterLevelMm: parsePositiveNumber(get('waterLevelMm')),
      platformLevelMm: parsePositiveNumber(get('platformLevelMm')),
    };

    items.push({
      ...candidateItem,
      ...codifyLineItemFields(candidateItem),
    });
  }

  return { items, headerText };
}

async function parseSpreadsheetFile(
  file: File
): Promise<{ items: LocalParsedItem[]; rawText: string; headerText: string }> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const collectedItems: LocalParsedItem[] = [];
  const textChunks: string[] = [];
  const headerChunks: string[] = [];

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });
    const parsed = parseRowsAsItems(rows);
    if (parsed.items.length > 0) {
      collectedItems.push(...parsed.items);
    }
    if (parsed.headerText.trim()) {
      headerChunks.push(parsed.headerText);
    }
    textChunks.push(XLSX.utils.sheet_to_csv(sheet));
  }

  return {
    items: collectedItems,
    rawText: textChunks.join('\n'),
    headerText: headerChunks.join('\n'),
  };
}

function parseDelimitedTextBlock(text: string): LocalParsedItem[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const tabLines = lines.filter((l) => l.includes('\t'));
  if (tabLines.length >= 2) {
    const rows = tabLines.map((l) => l.split('\t'));
    const parsed = parseRowsAsItems(rows);
    if (parsed.items.length > 0) return parsed.items;
  }
  const pipeLines = lines.filter((l) => (l.match(/\|/g) || []).length >= 3);
  if (pipeLines.length >= 2) {
    const rows = pipeLines.map((l) => l.replace(/^\||\|$/g, '').split('|').map((c) => c.trim()));
    const parsed = parseRowsAsItems(rows);
    if (parsed.items.length > 0) return parsed.items;
  }
  return [];
}

function extractInlineEmailItems(text: string): LocalParsedItem[] {
  const items: LocalParsedItem[] = [];
  const patterns: Array<{ regex: RegExp; family: ValveFamily; label: string }> = [
    {
      regex: /sluice\s*gates?\s*(?:\((\d+)\s*nos?\.?\)|[-:]\s*(\d+)\s*nos?\.?|\b(\d+)\s*nos?\.?\b)/gi,
      family: 'SLUICE_GATE',
      label: 'RECTANGULAR SLUICE GATE',
    },
    {
      regex: /(butterfly|ball|check|nrv|globe|plug|gate)\s*valves?\s*(?:\((\d+)\s*nos?\.?\)|[-:]\s*(\d+)\s*nos?\.?)/gi,
      family: 'GATE',
      label: 'VALVE',
    },
  ];

  for (const p of patterns) {
    let match: RegExpExecArray | null;
    while ((match = p.regex.exec(text)) !== null) {
      const qtyStr = p.family === 'SLUICE_GATE' ? match[1] || match[2] || match[3] : match[2] || match[3];
      const qty = Math.max(1, Number(qtyStr) || 1);
      const label =
        p.family === 'SLUICE_GATE'
          ? p.label
          : `${match[1].toUpperCase()} VALVE`;
      const fam = p.family === 'SLUICE_GATE' ? 'SLUICE_GATE' : classifyValveFamily(label);
      items.push({
        tagNo: '',
        family: fam,
        valveType: label,
        qty,
        application: 'As per RFQ email',
        designStd: '-',
        testingStd: '-',
        size: 'Refer Spec',
        ratingClass: '-',
        endConnection: fam === 'SLUICE_GATE' ? 'Wall Mounted' : '-',
        bodyCover: 'Refer Spec',
        trimPrimary: '-',
        trimSeat: '-',
        trimSecondary: fam === 'PLUG' ? '' : '-',
        operation: '-',
        additionalRequirement: 'Extracted from email summary (attach BOQ Excel/CSV for full row specs)',
        remarks: '',
        isRegret: false,
      });
    }
  }
  return items;
}

const KNOWN_COMPANIES: Array<[RegExp, string]> = [
  [/tatasteel|tata\s*steel/i, 'Tata Steel Limited'],
  [/lntecc|larsen\s*(?:&|and)\s*toubro|\bl\s*&\s*t\b/i, 'Larsen & Toubro Limited'],
  [/sail[\s-]*isp/i, 'SAIL-ISP'],
  [/\bjsw\b|jindal\s*steel/i, 'JSW Steel Limited'],
  [/\bjspl\b/i, 'Jindal Steel & Power Ltd.'],
  [/arcelormittal|\bam\/ns\b/i, 'ArcelorMittal Nippon Steel India'],
  [/\b(?:ril|reliance\s*industries)\b/i, 'Reliance Industries Limited'],
  [/\biocl\b|indian\s*oil/i, 'Indian Oil Corporation Ltd.'],
  [/\bbpcl\b|bharat\s*petroleum/i, 'Bharat Petroleum Corporation Ltd.'],
  [/\bhpcl\b|hindustan\s*petroleum/i, 'Hindustan Petroleum Corporation Ltd.'],
  [/\bongc\b/i, 'ONGC'],
  [/\bntpc\b/i, 'NTPC Limited'],
  [/\bbhel\b/i, 'Bharat Heavy Electricals Ltd.'],
  [/\bgail\b/i, 'GAIL (India) Limited'],
  [/\bvedanta\b/i, 'Vedanta Limited'],
  [/\bhindalco\b/i, 'Hindalco Industries Limited'],
  [/\badani\b/i, 'Adani Group'],
  [/\bthermax\b/i, 'Thermax Limited'],
  [/\bisgec\b/i, 'ISGEC Heavy Engineering Ltd.'],
  [/\bthyssenkrupp\b/i, 'ThyssenKrupp Industries India'],
  [/\bshapoorji\b|\bspcl\b/i, 'Shapoorji Pallonji & Co. Pvt. Ltd.'],
  [/\bafcons\b/i, 'Afcons Infrastructure Limited'],
  [/\bmeil\b|megha\s*engineering/i, 'Megha Engineering & Infrastructures Ltd.'],
  [/\badnoc\b/i, 'ADNOC'],
  [/\bpetrofac\b/i, 'Petrofac'],
  [/\bl&t\s*hydrocarbon|\blteh\b/i, 'L&T Energy Hydrocarbon'],
];

const VTI_SELF_REGEX = /vtivalves|valve[\s-]*tech\s*industries|\bvti\s+group\b/i;

const GENERIC_EMAIL_DOMAINS = [
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'yahoo.co.in',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'rediffmail.com',
  'icloud.com',
  'protonmail.com',
];

function isVtiEmail(email: string): boolean {
  return VTI_SELF_REGEX.test(email);
}

function cleanFieldValue(raw: string): string {
  return raw
    .replace(/^[\s:.,;-]+/, '')
    .replace(/[\s,;-]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatCompanyFromDomain(domain: string): string {
  const lower = domain.toLowerCase();
  for (const [re, name] of KNOWN_COMPANIES) {
    if (re.test(lower)) return name;
  }
  const stem = lower.split('.')[0] || '';
  if (!stem) return '';
  return stem
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => (part.length <= 3 ? part.toUpperCase() : part.charAt(0).toUpperCase() + part.slice(1)))
    .join(' ');
}

function parseFlexibleDate(raw: string): string | null {
  const s = raw.trim();
  // YYYY-MM-DD
  let m = s.match(/\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b/);
  if (m) {
    const [_, y, mo, d] = m;
    const dt = new Date(Number(y), Number(mo) - 1, Number(d));
    if (!Number.isNaN(dt.getTime())) return dt.toISOString().slice(0, 10);
  }
  // DD/MM/YYYY or DD-MM-YYYY or DD.MM.YYYY (Indian/UAE convention)
  m = s.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})\b/);
  if (m) {
    const d = Number(m[1]);
    const mo = Number(m[2]);
    let y = Number(m[3]);
    if (y < 100) y += 2000;
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
      const dt = new Date(y, mo - 1, d);
      if (!Number.isNaN(dt.getTime())) return dt.toISOString().slice(0, 10);
    }
  }
  // DD Month YYYY (e.g. 14 Nov 2025, 14th November, 2025)
  m = s.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,9}),?\s+(\d{4})\b/);
  if (m) {
    const parsed = new Date(`${m[2]} ${m[1]}, ${m[3]}`);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10);
  }
  // Fallback native parse
  const fallback = new Date(s.replace(/\b(\d{1,2})(?:st|nd|rd|th)\b/i, '$1'));
  if (!Number.isNaN(fallback.getTime()) && fallback.getFullYear() >= 2015 && fallback.getFullYear() <= 2035) {
    return fallback.toISOString().slice(0, 10);
  }
  return null;
}

function isLikelyPersonName(line: string): boolean {
  const cleaned = line.replace(/^(?:mr\.?|mrs\.?|ms\.?|dr\.?|er\.?|shri)\s+/i, '').trim();
  if (!cleaned || cleaned.length < 3 || cleaned.length > 48) return false;
  if (/@|https?:|\d{4}|ltd|limited|pvt|inc|corp|llp|llc|industries|engineering|projects|dear|regards|thank|valve|enquiry|rfq|tender/i.test(cleaned)) {
    return false;
  }
  const words = cleaned.split(/\s+/);
  return words.length >= 1 && words.length <= 4 && words.every((w) => /^[A-Za-z][A-Za-z.'-]*$/.test(w));
}

function isLikelyCompanyLine(line: string): boolean {
  const cleaned = cleanFieldValue(line);
  if (!cleaned || cleaned.length < 3 || cleaned.length > 90) return false;
  if (VTI_SELF_REGEX.test(cleaned)) return false;
  if (/@|https?:|dear\s|regards|subject:|from:|to:|sent:|date:|thanks/i.test(cleaned)) return false;
  return /\b(?:pvt\.?\s*ltd\.?|private\s*limited|limited|ltd\.?|llp|llc|inc\.?|corp\.?|corporation|industries|engineering|engineers|construction|infrastructures?|infra|projects|steel|power|energy|petrochemicals?|refineries|chemicals|enterprises|group|epc|fze|fzco|wll)\b/i.test(
    cleaned
  );
}

function extractPhoneNumber(text: string): string {
  // Priority 1: labeled phone numbers
  const labeled = text.match(
    /(?:Mob(?:ile)?|Cell|Ph(?:one)?|Tel(?:ephone)?|Contact(?:\s*No\.?)?|Call|WhatsApp|Direct|Office|M|T)\s*[:.#/-]?\s*((?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{2,5}\)?[\s.-]?){2,4}\d{2,5})/i
  );
  if (labeled?.[1]) {
    const candidate = labeled[1].trim().replace(/[\s.-]+$/, '');
    const digits = candidate.replace(/\D/g, '');
    if (digits.length >= 8 && digits.length <= 15) return candidate;
  }
  // Priority 2: explicit +91 / +971 / international format
  const intl = text.match(/(\+(?:91|971|1|44|966|974|968|965|973)[\s.-]?(?:\d[\s.-]?){7,12}\d)/);
  if (intl?.[1]) {
    const digits = intl[1].replace(/\D/g, '');
    if (digits.length >= 10 && digits.length <= 14) return intl[1].trim();
  }
  // Priority 3: standalone 10-digit Indian mobile (starts 6-9)
  const mobile = text.match(/\b([6-9]\d{4}[\s.-]?\d{5}|[6-9]\d{9})\b/);
  if (mobile?.[1]) return mobile[1].trim();
  return '';
}

export function extractEmailMetadata(emailText: string, extraMetaText = '') {
  const source = [emailText, extraMetaText].filter((s) => s.trim().length > 0).join('\n');
  const lines = source
    .split(/\r?\n/)
    .map((l) => l.replace(/^[>\s]+/, '').trim())
    .filter((l) => l.length > 0);

  let contactName = '';
  let contactEmail = '';
  let customerCompany = '';
  let customerAddress = '';
  let enquiryRef = '';
  let enquiryDate = '';
  let projectName = '';

  // 1) Parse From: header (ignoring VTI's own address when looking through forwarded threads)
  const fromMatches = Array.from(source.matchAll(/^(?:From|Sender|Sent\s+by)\s*:\s*(.+)$/gim));
  for (const fm of fromMatches) {
    const rawFrom = fm[1].trim();
    const emailHit = rawFrom.match(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/i);
    if (emailHit && isVtiEmail(emailHit[0])) continue;
    if (emailHit && !contactEmail) {
      contactEmail = emailHit[0].trim();
    }
    const namePart = rawFrom
      .replace(/<[^>]+>/g, '')
      .replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi, '')
      .replace(/["'()\[\]]/g, '')
      .trim();
    if (namePart && !contactName && !VTI_SELF_REGEX.test(namePart)) {
      contactName = namePart;
    }
    if (contactEmail && contactName) break;
  }

  // 2) Fallback: scan any non-VTI "Name <email>" or standalone email address
  if (!contactEmail) {
    const angleMatches = Array.from(source.matchAll(/([A-Za-z][A-Za-z .'-]{2,40}?)\s*<([\w.+-]+@[\w.-]+\.[a-z]{2,})>/g));
    for (const m of angleMatches) {
      if (!isVtiEmail(m[2])) {
        contactEmail = m[2].trim();
        if (!contactName && isLikelyPersonName(m[1])) {
          contactName = cleanFieldValue(m[1]);
        }
        break;
      }
    }
  }
  if (!contactEmail) {
    const labeledEmail = source.match(/(?:E-?mail(?:\s*ID)?|Mail(?:\s*ID)?)\s*[:.-]\s*([\w.+-]+@[\w.-]+\.[a-z]{2,})/i);
    if (labeledEmail?.[1] && !isVtiEmail(labeledEmail[1])) {
      contactEmail = labeledEmail[1].trim();
    }
  }
  if (!contactEmail) {
    const allEmails = Array.from(source.matchAll(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi));
    for (const m of allEmails) {
      if (!isVtiEmail(m[0])) {
        contactEmail = m[0].trim();
        break;
      }
    }
  }

  // 3) Labeled Kind Attention / Contact Person
  if (!contactName) {
    const attnMatch = source.match(
      /^(?:Kind\s*Attn|Kind\s*Attention|Attn|Attention|Contact(?:\s*Person|\s*Name)?|Buyer(?:\s*Name)?|Enquiry\s*By|Requested\s*By)\s*[:.-]\s*(.+)$/im
    );
    if (attnMatch?.[1]) {
      const val = cleanFieldValue(attnMatch[1].replace(/<[^>]+>/g, '').replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi, ''));
      if (val && !VTI_SELF_REGEX.test(val) && val.length <= 70) {
        contactName = val;
      }
    }
  }

  // 4) Email signature block (after Thanks & Regards / Best Regards / Regards / Sincerely)
  let sigStartIdx = -1;
  for (let i = 0; i < lines.length; i++) {
    if (/^(?:thanks?\s*(?:&|and)?\s*regards?|best\s*regards?|warm\s*regards?|with\s*regards?|kind\s*regards?|regards?|yours\s*(?:sincerely|faithfully|truly)|sincerely|cheers)[,.\s-]*$/i.test(lines[i])) {
      sigStartIdx = i;
    }
  }
  if (sigStartIdx >= 0) {
    const sigLines = lines.slice(sigStartIdx + 1, sigStartIdx + 10);
    for (const line of sigLines) {
      if (!contactName && isLikelyPersonName(line) && !VTI_SELF_REGEX.test(line)) {
        contactName = cleanFieldValue(line);
      } else if (!customerCompany && isLikelyCompanyLine(line)) {
        customerCompany = cleanFieldValue(line);
      }
    }
    if (!customerAddress) {
      const addrLine = sigLines.find(
        (l) =>
          !VTI_SELF_REGEX.test(l) &&
          /\b(?:p\.?\s*o\.?\s*box|\d{6}|road|rd\.|street|st\.|plot|sector|phase|industrial|estate|midc|gidc|nagar|marg|avenue|tower|park|mumbai|pune|delhi|chennai|kolkata|hyderabad|bengaluru|bangalore|ahmedabad|vadodara|surat|jamshedpur|kalinganagar|dubai|abu\s*dhabi|sharjah|india|uae)\b/i.test(
            l
          ) &&
          l.length >= 8 &&
          l.length <= 160 &&
          !/@/.test(l)
      );
      if (addrLine) customerAddress = cleanFieldValue(addrLine);
    }
  }

  // 5) Explicit Customer / Company label
  const companyLabel = source.match(
    /^(?:Company(?:\s*Name)?|Client(?:\s*Name)?|Customer(?:\s*Name)?|Organization|Organisation|Firm(?:\s*Name)?|Buyer|Account|Party(?:\s*Name)?|M\/s\.?)\s*[:.-]\s*(.+)$/im
  );
  if (companyLabel?.[1]) {
    const val = cleanFieldValue(companyLabel[1]);
    if (val && !VTI_SELF_REGEX.test(val) && val.length <= 100) {
      customerCompany = val;
    }
  }
  if (!customerCompany) {
    const msInline = source.match(/\bM\/s\.?\s+([A-Z][A-Za-z0-9&.,'() -]{3,65})/);
    if (msInline?.[1] && !VTI_SELF_REGEX.test(msInline[1])) {
      customerCompany = cleanFieldValue(msInline[1]);
    }
  }
  if (!customerCompany) {
    for (const [re, canonical] of KNOWN_COMPANIES) {
      if (re.test(source)) {
        customerCompany = canonical;
        break;
      }
    }
  }
  if (!customerCompany && contactEmail) {
    const domain = contactEmail.split('@')[1]?.toLowerCase() || '';
    if (domain && !GENERIC_EMAIL_DOMAINS.includes(domain) && !VTI_SELF_REGEX.test(domain)) {
      customerCompany = formatCompanyFromDomain(domain);
    }
  }
  if (!customerCompany) {
    const foundCompLine = lines.find((l) => isLikelyCompanyLine(l) && l.length <= 80);
    if (foundCompLine) customerCompany = cleanFieldValue(foundCompLine);
  }

  // 6) Customer Address / Delivery Location
  const addrMatch = source.match(
    /^(?:Address|Customer\s*Address|Billing\s*Address|Office\s*Address|Regd\.?\s*Office|Delivery\s*(?:Address|Location)|Consignee(?:\s*Address)?|Ship\s*To|Plant\s*Location|Site\s*Location|Location|Works)\s*[:.-]\s*(.+)$/im
  );
  if (addrMatch?.[1]) {
    const val = cleanFieldValue(addrMatch[1]);
    if (val && !VTI_SELF_REGEX.test(val)) {
      customerAddress = val;
    }
  }

  // 7) Phone number
  const contactPhone = extractPhoneNumber(source);

  // 8) Subject & Project Name
  const subjectMatch = source.match(/^(?:Subject|Sub)\s*:\s*(.+)$/im);
  const subject = subjectMatch?.[1]?.replace(/^(?:re|fw|fwd)\s*:\s*/gi, '').trim() || '';

  const projMatch = source.match(
    /^(?:Project(?:\s*Name)?|Job(?:\s*Name)?|Work(?:\s*Name)?|Package|End\s*User|Plant|Unit)\s*[:.-]\s*(.+)$/im
  );
  if (projMatch?.[1]) {
    projectName = cleanFieldValue(projMatch[1]).slice(0, 120);
  } else if (subject) {
    projectName = subject;
  }

  // 9) Enquiry / RFQ Reference
  const labeledRfq = source.match(
    /^(?:RFQ|RFP|Enquiry|Inquiry|Tender|PR|Indent|NIQ|NIT|Bid|Mail\s*Ref|Reference|Ref)(?:\s*(?:No\.?|Ref\.?|Number|ID|#))?\s*[:.-]\s*([^\n]{2,60})$/im
  );
  if (labeledRfq?.[1]) {
    const val = cleanFieldValue(labeledRfq[1]);
    if (val && !/^(for|reg|regarding|is|attached)$/i.test(val)) {
      enquiryRef = val.slice(0, 48);
    }
  }
  if (!enquiryRef) {
    const inlineRfq = `${subject}\n${source}`.match(
      /(?:RFQ|RFP|Enquiry|Inquiry|Tender|PR|Indent|NIQ|NIT)\s*(?:No\.?|Ref\.?|#)?[:\s-]+([A-Z0-9][A-Z0-9/._-]{2,32})/i
    );
    if (inlineRfq?.[1] && !/^(for|reg|regarding|dated|date|submission|valves?|supply|gate)$/i.test(inlineRfq[1])) {
      enquiryRef = inlineRfq[1].trim();
    }
  }
  if (!enquiryRef && subject) {
    enquiryRef = subject.slice(0, 48);
  }

  // 10) Enquiry Date
  const dateLabelMatch = source.match(
    /^(?:Sent|Enquiry\s*Date|Inquiry\s*Date|RFQ\s*Date|Dated?|Dt\.?)\s*[:.-]\s*(.+)$/im
  );
  if (dateLabelMatch?.[1]) {
    const parsed = parseFlexibleDate(dateLabelMatch[1]);
    if (parsed) enquiryDate = parsed;
  }
  if (!enquiryDate) {
    enquiryDate = new Date().toISOString().slice(0, 10);
  }

  // 11) Revision detection
  const prevOfferMatch = source.match(/\b(VTIQB\d{5,9})(?:\s*Rev\s*(\d+))?/i);
  const isRevision =
    Boolean(prevOfferMatch) || /revise\s+the\s+offer|revised\s+annex|old\s+annex/i.test(source);
  const previousOfferRef = prevOfferMatch?.[1]?.toUpperCase() || '';
  const priorRev = prevOfferMatch?.[2] ? Number(prevOfferMatch[2]) : 0;
  const revisionNo = isRevision ? Math.max(1, priorRev + 1) : 0;
  const revisionReason = isRevision
    ? /revised\s+annex/i.test(source)
      ? 'Customer requested revised offer against updated Annex-1'
      : 'Revision detected from trailing email thread'
    : '';

  // 12) Currency hint
  let suggestedCurrency: CurrencyCode = 'INR';
  if (
    /\bAED\b|dubai|uae|abu\s*dhabi/i.test(source) &&
    !/mumbai|jamshedpur|burnpur|kalinganagar|india/i.test(source)
  ) {
    suggestedCurrency = 'AED';
  } else if (/\bUSD\b|\$\s*\d/i.test(source)) {
    suggestedCurrency = 'USD';
  }

  return {
    contactName,
    contactEmail,
    contactPhone,
    customerCompany,
    customerAddress,
    enquiryRef,
    enquiryDate,
    projectName,
    suggestedQuoteRef: previousOfferRef || '',
    isRevision,
    previousOfferRef,
    revisionNo,
    revisionReason,
    suggestedCurrency,
  };
}

export function buildComplianceFromText(
  combinedText: string,
  attachedNames: string[]
): {
  missingDocuments: LocalRfqAnalysisResult['missingDocuments'];
  documentDiscrepancies: LocalRfqAnalysisResult['documentDiscrepancies'];
  complianceRisks: LocalRfqAnalysisResult['complianceRisks'];
  deviations: LocalRfqAnalysisResult['deviations'];
  submissionChecklist: LocalRfqAnalysisResult['submissionChecklist'];
} {
  const lower = combinedText.toLowerCase();
  const namesLower = attachedNames.map((n) => n.toLowerCase());

  const missingDocuments: LocalRfqAnalysisResult['missingDocuments'] = [];
  const docChecks: Array<[RegExp, string, RegExp, string]> = [
    [/\bboq\b|bill of quantities/i, 'BOQ / Valve Data Sheet', /boq|xlsx|xls|csv/, 'Required to verify complete line-item quantities and specs.'],
    [/scope of work/i, 'Scope of Work Document', /scope|sow/, 'Referenced in enquiry; verify inclusions before final pricing.'],
    [/packing.*marking|transportation\s*std/i, 'Packing, Marking & Transportation Standard', /pack|mark|gsp.*22/, 'Special packing/ISPM-15 crating adds cost vs Ex-Works standard.'],
    [/approved\s*(?:make|vendor)/i, 'Approved Make / Vendor List', /vendor|make|avl/, 'Confirm VTI & bought-out actuator/fastener makes are approved.'],
    [/painting\s*spec|gsp.*14/i, 'Painting Specification', /paint|gsp.*14/, 'Verify DFT microns and surface prep vs standard shop coat.'],
    [/general\s*condition\s*of\s*supply|\bgcs\b/i, 'General Conditions of Supply', /general.*cond|gcs/, 'Must be reviewed for commercial deviations prior to quoting.'],
    [/revised\s*annex[\s-]*1/i, 'Revised Annex-1 Schedule', /annex/, 'Confirm latest revision is used rather than superseded sheet.'],
  ];

  for (const [mentionRe, docName, fileRe, impact] of docChecks) {
    if (mentionRe.test(combinedText) && !namesLower.some((n) => fileRe.test(n))) {
      missingDocuments.push({
        documentName: docName,
        referencedIn: 'RFQ Email / Text',
        impact,
      });
    }
  }

  const documentDiscrepancies: LocalRfqAnalysisResult['documentDiscrepancies'] = [];
  if (/kalinganagar/i.test(combinedText) && /jamshedpur|tinplate|tcil/i.test(combinedText)) {
    documentDiscrepancies.push({
      issue: 'Multiple plant locations referenced (Kalinganagar vs Jamshedpur/TCIL)',
      sourceA: 'Email header / standard attachments',
      sourceB: 'Subject line / project reference',
      recommendation: 'Confirm exact consignee address and delivery site before PO.',
    });
  }
  if (/old\s*annex|revised\s*annex/i.test(combinedText)) {
    documentDiscrepancies.push({
      issue: 'Superseded Annex-1 revision flagged in email thread',
      sourceA: 'Earlier submission',
      sourceB: 'Latest customer trailing mail',
      recommendation: 'Cross-check all quantities and MOCs against latest Annex-1.',
    });
  }

  const complianceRisks: LocalRfqAnalysisResult['complianceRisks'] = [];
  const deviations: LocalRfqAnalysisResult['deviations'] = [];

  const termRules: Array<{
    test: RegExp;
    clause: string;
    requirement: string;
    vtiDefault: string;
    severity: 'high' | 'medium' | 'low';
    actionNeeded: string;
    annexure: string;
    deviationText: string;
  }> = [
    {
      test: /\bf\.?o\.?t\.?\b|\bfor\s+site\b|\bcif\b|\bddp\b/i,
      clause: 'Price Basis / Delivery Terms',
      requirement: 'Delivered basis (F.O.T. / CIF / DDP) requested',
      vtiDefault: 'EX-WORKS (Taloja, Navi Mumbai)',
      severity: 'high',
      actionNeeded: 'Quote freight separately or submit commercial deviation.',
      annexure: 'Commercial Deviation',
      deviationText: 'Prices offered are Ex-Works Taloja, Navi Mumbai. Freight and transit insurance to buyer account.',
    },
    {
      test: /2[\s-]*years?\s*(?:o&m|operation|spare)|two[\s-]*years?\s*(?:o&m|operation)/i,
      clause: '2-Year O&M Spares',
      requirement: 'Recommended 2-year O&M spares schedule requested',
      vtiDefault: 'Spares excluded from base valve price',
      severity: 'medium',
      actionNeeded: 'Submit recommended spares list as optional separate quote.',
      annexure: 'Technical Deviation',
      deviationText: 'Two-year O&M spares are excluded from base offer and can be quoted separately as optional items.',
    },
    {
      test: /commissioning\s*spares|start[\s-]*up\s*spares/i,
      clause: 'Commissioning Spares',
      requirement: 'Commissioning / start-up spares in vendor scope',
      vtiDefault: 'Excluded unless priced separately',
      severity: 'medium',
      actionNeeded: 'Clarify exact spare quantities or price separately.',
      annexure: 'Exclusions',
      deviationText: 'Commissioning / start-up spares are excluded unless itemized and priced separately in BOQ.',
    },
    {
      test: /\b(?:tpi|third\s*party\s*inspection)\b/i,
      clause: 'Third-Party Inspection (TPI)',
      requirement: 'TPI inspection requirements mentioned',
      vtiDefault: 'TPI charges excluded from VTI scope',
      severity: 'high',
      actionNeeded: 'State clearly that TPI agency fees are in buyer scope.',
      annexure: 'Commercial Deviation',
      deviationText: 'Internal hydro test for body & seat is included. Third-party inspection agency charges shall be in buyer scope.',
    },
    {
      test: /liquidated\s*damages|\bld\b|performance\s*(?:&|and)?\s*guarantee|\bp&g\b/i,
      clause: 'P&G Test / Liquidated Damages',
      requirement: 'Performance guarantee test or LD clause referenced',
      vtiDefault: 'Hydro test + 12/18 mo manufacturing warranty only',
      severity: 'high',
      actionNeeded: 'Cap liability and clarify factory test basis.',
      annexure: 'Commercial Deviation',
      deviationText: 'Performance testing is limited to factory hydro/seat tests per applicable valve standard. Warranty limited to 12/18 months.',
    },
    {
      test: /first\s*fill|10%\s*extra\s*(?:oil|lubricant|fastener)/i,
      clause: 'First Fill & Surplus Consumables',
      requirement: 'First fill lubricants or surplus fasteners mentioned',
      vtiDefault: 'Standard factory lubrication & exact BOQ qty only',
      severity: 'medium',
      actionNeeded: 'Exclude extra 10% surplus unless priced separately.',
      annexure: 'Exclusions',
      deviationText: 'Supply covers exact BOQ quantities with standard factory lubrication only; surplus fasteners/lubricants excluded.',
    },
    {
      test: /plant\s*3d|autocad|3d\s*model/i,
      clause: '3D / AutoCAD Deliverables',
      requirement: '3D model / Plant 3D CAD format requested',
      vtiDefault: 'Standard 2D GA drawing (PDF) submitted for approval',
      severity: 'low',
      actionNeeded: 'Clarify standard 2D PDF GA drawing deliverable.',
      annexure: 'Technical Deviation',
      deviationText: 'VTI will furnish standard 2D General Arrangement drawings in PDF format for approval after PO.',
    },
    {
      test: /\bie4\b|\bip65\b|\batex\b|flame\s*proof/i,
      clause: 'Electrical / Actuator Protection',
      requirement: 'Special motor/actuator class (IE4 / IP65 / ATEX / Flameproof)',
      vtiDefault: 'Confirm actuator OEM cost & lead time',
      severity: 'high',
      actionNeeded: 'Validate actuator pricing and delivery schedule before quote.',
      annexure: 'Technical Deviation',
      deviationText: 'Actuator/motor enclosure and efficiency class subject to OEM availability and confirmed pricing at PO stage.',
    },
    {
      test: /\bibr\b|form\s*iii/i,
      clause: 'IBR Certification',
      requirement: 'IBR approval / Form III-C required',
      vtiDefault: 'IBR charges & timelines applicable where specified',
      severity: 'medium',
      actionNeeded: 'Verify IBR inspection charges and lead time are factored.',
      annexure: 'Technical Deviation',
      deviationText: 'IBR Form III-C will be furnished for IBR-marked line items only; additional statutory fees at actuals.',
    },
  ];

  for (const rule of termRules) {
    if (rule.test.test(combinedText)) {
      complianceRisks.push({
        clause: rule.clause,
        requirement: rule.requirement,
        vtiDefault: rule.vtiDefault,
        severity: rule.severity,
        actionNeeded: rule.actionNeeded,
      });
      deviations.push({
        annexureGroup: rule.annexure,
        documentClause: rule.clause,
        pageNo: '-',
        originalText: rule.requirement,
        proposedDeviation: rule.deviationText,
      });
    }
  }

  const submissionChecklist: LocalRfqAnalysisResult['submissionChecklist'] = [];
  if (/sign(?:ed)?\s*and\s*stamp|stamp\s*each\s*page/i.test(lower)) {
    submissionChecklist.push({
      item: 'Signed & stamped Technical Specification / Datasheet (all pages)',
      requiresSignStamp: true,
    });
  }
  if (/annex[\s-]*1/i.test(lower)) {
    submissionChecklist.push({
      item: 'Completed Annex-1 / Deviation Schedule',
      requiresSignStamp: true,
    });
  }
  if (/general\s*condition\s*of\s*supply|\bgcs\b/i.test(lower)) {
    submissionChecklist.push({
      item: 'Signed & stamped General Conditions of Supply confirmation',
      requiresSignStamp: true,
    });
  }
  if (/packing.*marking/i.test(lower)) {
    submissionChecklist.push({
      item: 'Acknowledged Packing, Marking & Transportation standard',
      requiresSignStamp: true,
    });
  }
  submissionChecklist.push({
    item: 'Commercial offer on VTI letterhead (verify rates & delivery)',
    requiresSignStamp: false,
  });

  return {
    missingDocuments,
    documentDiscrepancies,
    complianceRisks,
    deviations,
    submissionChecklist,
  };
}

export function draftDeviationsLocally(
  tenderNotes: string,
  terms: CommercialTerms
): Array<{
  annexureGroup: string;
  documentClause: string;
  pageNo: string;
  originalText: string;
  proposedDeviation: string;
}> {
  const { deviations } = buildComplianceFromText(tenderNotes, []);
  if (deviations.length > 0) return deviations;

  return [
    {
      annexureGroup: 'Commercial Deviation',
      documentClause: 'Price Basis & Freight',
      pageNo: '-',
      originalText: 'Customer delivery basis as per tender',
      proposedDeviation: `Prices are ${terms.priceBasis}. Freight charges: ${terms.freightCharges}. Taxes: ${terms.taxes}.`,
    },
    {
      annexureGroup: 'Commercial Deviation',
      documentClause: 'Payment & Delivery',
      pageNo: '-',
      originalText: 'Tender payment and delivery schedule',
      proposedDeviation: `Payment: ${terms.paymentTerms}. Delivery: ${terms.delivery}. Validity: ${terms.quoteValidity}.`,
    },
    {
      annexureGroup: 'Technical Deviation',
      documentClause: 'Testing & Guarantee',
      pageNo: '-',
      originalText: 'Additional testing / inspection clauses',
      proposedDeviation: `Hydro test for body & seat only included; TPI & extra NDT excluded. Guarantee: ${terms.guarantee}.`,
    },
  ];
}

export async function analyzeRfqLocally(params: {
  emailText: string;
  files: File[];
  currencyHint: CurrencyCode;
}): Promise<LocalRfqAnalysisResult> {
  const items: LocalParsedItem[] = [];
  const textParts: string[] = [params.emailText];
  const metaHeaderParts: string[] = [];
  const attachedNames: string[] = [];
  const skippedBinaryFiles: string[] = [];

  for (const file of params.files) {
    attachedNames.push(file.name);
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.xlsx') || lower.endsWith('.xls') || lower.endsWith('.csv')) {
      const sheetRes = await parseSpreadsheetFile(file);
      if (sheetRes.items.length > 0) {
        items.push(...sheetRes.items);
      }
      if (sheetRes.headerText) {
        metaHeaderParts.push(sheetRes.headerText);
      }
      if (sheetRes.rawText) {
        textParts.push(sheetRes.rawText);
      }
    } else if (lower.endsWith('.txt') || lower.endsWith('.eml') || file.type.startsWith('text/')) {
      const t = await file.text();
      textParts.push(t);
      metaHeaderParts.push(t);
      const fromTextTable = parseDelimitedTextBlock(t);
      if (fromTextTable.length > 0) items.push(...fromTextTable);
    } else if (lower.endsWith('.pdf') || file.type.startsWith('image/') || file.type === 'application/pdf') {
      skippedBinaryFiles.push(file.name);
    }
  }

  // Fallback: detect pasted Excel/Outlook tables inside email box
  if (items.length === 0 && params.emailText.trim()) {
    const pastedTable = parseDelimitedTextBlock(params.emailText);
    if (pastedTable.length > 0) {
      items.push(...pastedTable);
    } else {
      items.push(...extractInlineEmailItems(params.emailText));
    }
  }

  const meta = extractEmailMetadata(params.emailText, metaHeaderParts.join('\n'));
  const combinedText = textParts.join('\n');
  const compliance = buildComplianceFromText(combinedText, attachedNames);

  const hasSluice = items.some((i) => i.family === 'SLUICE_GATE');
  const hasStd = items.some((i) => i.family !== 'SLUICE_GATE');
  const workflowType: LocalRfqAnalysisResult['workflowType'] =
    hasSluice && hasStd ? 'mixed' : hasSluice ? 'special_sluice_gates' : 'standard_valves';

  const missingMetaFields: string[] = [];
  if (!meta.customerCompany) missingMetaFields.push('Customer Company');
  if (!meta.contactName) missingMetaFields.push('Kind Attn');
  if (!meta.contactEmail && !meta.contactPhone) missingMetaFields.push('Contact Email/Phone');

  const summaryParts = [
    `Parsed locally with Built-in Rule Engine (No AI / zero API cost).`,
    `Extracted ${items.length} line item(s)`,
    compliance.complianceRisks.length > 0
      ? `flagged ${compliance.complianceRisks.length} compliance risk(s)`
      : '',
    missingMetaFields.length > 0
      ? `Please complete in Customer & Terms: ${missingMetaFields.join(', ')}`
      : '',
    skippedBinaryFiles.length > 0
      ? `Note: ${skippedBinaryFiles.length} PDF/image attachment(s) skipped in No-AI mode (${skippedBinaryFiles.join(', ')})`
      : '',
  ].filter(Boolean);

  return {
    customerCompany: meta.customerCompany,
    customerAddress: meta.customerAddress,
    contactName: meta.contactName,
    contactEmail: meta.contactEmail,
    contactPhone: meta.contactPhone,
    enquiryRef: meta.enquiryRef,
    enquiryDate: meta.enquiryDate,
    projectName: meta.projectName,
    suggestedQuoteRef: meta.suggestedQuoteRef,
    workflowType,
    isRevision: meta.isRevision,
    previousOfferRef: meta.previousOfferRef,
    revisionNo: meta.revisionNo,
    revisionReason: meta.revisionReason,
    executiveSummary: summaryParts.join('. '),
    suggestedCurrency: meta.suggestedCurrency || params.currencyHint,
    items,
    missingDocuments: compliance.missingDocuments,
    documentDiscrepancies: compliance.documentDiscrepancies,
    complianceRisks: compliance.complianceRisks,
    deviations: compliance.deviations,
    submissionChecklist: compliance.submissionChecklist,
    skippedBinaryFiles,
  };
}

export function downloadBoqTemplateXlsx(): void {
  const rows = [
    [
      'Sl. No.',
      'Customer Tag No.',
      'Material Code',
      'Type of Valve',
      'Valve Size (DN)',
      'Pressure Class',
      'End Connection',
      'Body',
      'Side Piece / Bonnet',
      'Obturator (Disc/Ball/Wedge)',
      'Seat',
      'Shaft / Stem',
      'Operation',
      'Service Media',
      'Design Standard',
      'Testing Standard',
      'Qty. required (Nos)',
      'Remarks',
    ],
    [
      1,
      'XV-101',
      'MAT-GV-150-WCB',
      'Gate valve bolted bonnet rising stem',
      '150',
      '150#',
      'Flanged End ASME B16.5 RF',
      'ASTM A216 Gr. WCB',
      'ASTM A216 Gr. WCB',
      'ASTM A216 Gr. WCB + 13% Cr.',
      '13% Cr. STEEL',
      'AISI SS 410',
      'Hand Wheel',
      'Cooling Water',
      'API 600',
      'API 598',
      10,
      'Graphite Packing, SPW SS 304 + Graphite Gasket, B7/2H, Locking',
    ],
    [
      2,
      'BV-204',
      'MAT-BV-050-CF8',
      'Ball valve 2pc floating full bore',
      '50',
      '150#',
      'Flanged End ASME B16.5 RF',
      'ASTM A351 Gr CF8',
      'ASTM A351 Gr CF8',
      'AISI SS 316L',
      'PTFE',
      'AISI SS 316L',
      'Lever',
      'DM Water',
      'ISO 17292',
      'API 598',
      6,
      'Fire safe as per API 607',
    ],
  ];

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, 'VTI_BOQ_Template');
  XLSX.writeFile(wb, 'VTI-RFQ-BOQ-Template.xlsx');
}

export function mapLocalItemsToQuoteMeta(analysis: LocalRfqAnalysisResult): {
  missingDocuments: MissingDocItem[];
  documentDiscrepancies: DiscrepancyItem[];
  complianceRisks: ComplianceRiskItem[];
  deviations: DeviationRow[];
  submissionChecklist: ChecklistItem[];
} {
  return {
    missingDocuments: analysis.missingDocuments.map((m, idx) => ({
      id: `miss_loc_${idx}_${Date.now()}`,
      documentName: m.documentName,
      referencedIn: m.referencedIn,
      impact: m.impact,
      resolved: false,
    })),
    documentDiscrepancies: analysis.documentDiscrepancies.map((d, idx) => ({
      id: `disc_loc_${idx}_${Date.now()}`,
      issue: d.issue,
      sourceA: d.sourceA,
      sourceB: d.sourceB,
      recommendation: d.recommendation,
    })),
    complianceRisks: analysis.complianceRisks.map((r, idx) => ({
      id: `risk_loc_${idx}_${Date.now()}`,
      clause: r.clause,
      requirement: r.requirement,
      vtiDefault: r.vtiDefault,
      severity: r.severity,
      actionNeeded: r.actionNeeded,
    })),
    deviations: analysis.deviations.map((d, idx) => ({
      id: `dev_loc_${idx}_${Date.now()}`,
      annexureGroup: d.annexureGroup,
      documentClause: d.documentClause,
      pageNo: d.pageNo,
      originalText: d.originalText,
      proposedDeviation: d.proposedDeviation,
    })),
    submissionChecklist: analysis.submissionChecklist.map((c, idx) => ({
      id: `chk_loc_${idx}_${Date.now()}`,
      item: c.item,
      requiresSignStamp: c.requiresSignStamp,
      done: false,
    })),
  };
}
