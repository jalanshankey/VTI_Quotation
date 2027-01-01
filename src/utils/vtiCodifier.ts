import { ValveFamily, ValveLineItem } from '../types/vti';
import {
  CodifierEntry,
  CodifierSegmentKey,
  VTI_FG_CONFLICTS,
  VTI_FG_TABLES,
} from '../data/vtiCodifierTables';

export type VtiCodeStatus = 'OK' | 'REVIEW REQUIRED' | 'NEW CODE REQUIRED';

export interface CodifierSegmentMeta {
  key: CodifierSegmentKey;
  label: string;
  width: number;
  naCode: string | null;
}

export const VTI_FG_EXPECTED_LENGTH = 31;
export const VTI_READY_VALVE_EXPECTED_LENGTH = 30;

export const VTI_FG_SEGMENTS: readonly CodifierSegmentMeta[] = [
  { key: 'valveType', label: 'Product / Valve Type', width: 3, naCode: null },
  { key: 'size', label: 'Size', width: 2, naCode: 'G0' },
  { key: 'ratingClass', label: 'Class / Rating', width: 2, naCode: 'C0' },
  { key: 'ends', label: 'Ends', width: 2, naCode: 'E0' },
  { key: 'bodyMaterial', label: 'Body Material', width: 2, naCode: 'F7' },
  { key: 'seat', label: 'Seat', width: 2, naCode: 'S0' },
  { key: 'obturator', label: 'Obturator', width: 2, naCode: 'A0' },
  { key: 'shaftStem', label: 'Shaft / Stem', width: 2, naCode: 'A0' },
  { key: 'packing', label: 'Packing', width: 2, naCode: 'P0' },
  { key: 'gasket', label: 'Gasket', width: 2, naCode: 'G0' },
  { key: 'fasteners', label: 'Fasteners', width: 2, naCode: 'F0' },
  { key: 'operation', label: 'Operation', width: 2, naCode: 'O0' },
  { key: 'designTemp', label: 'Design Temp', width: 1, naCode: '1' },
  { key: 'designPressure', label: 'Design Pressure', width: 1, naCode: '1' },
  { key: 'designStd', label: 'Design Std', width: 1, naCode: 'X' },
  { key: 'testingStd', label: 'Testing Std', width: 1, naCode: 'C' },
  { key: 'specialReq', label: 'Special Requirement', width: 1, naCode: '1' },
];

export interface SegmentMatchResult {
  key: CodifierSegmentKey;
  label: string;
  inputValue: string;
  matchedEntry: string;
  code: string;
  source: 'exact' | 'alias' | 'na_missing' | 'conflict' | 'unmapped';
  conflictCodes?: string[];
  suggestions?: string[];
}

export interface VtiCodificationResult {
  category: 'FG' | 'READY_VALVE';
  code: string;
  expectedLength: number;
  actualLength: number;
  status: VtiCodeStatus;
  segments: SegmentMatchResult[];
  notes: string[];
}

export interface DecodedVtiSegment {
  key: CodifierSegmentKey;
  label: string;
  code: string;
  description: string;
  isConflict: boolean;
}

export interface DecodedVtiCode {
  category: 'FG' | 'READY_VALVE';
  rawCode: string;
  expectedLength: number;
  actualLength: number;
  segments: DecodedVtiSegment[];
  warnings: string[];
}

function norm(s: string | undefined | null): string {
  return (s || '')
    .toUpperCase()
    .replace(/\u00D7/g, 'X')
    .replace(/["”“]/g, '"')
    .replace(/['’]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function compact(s: string): string {
  return norm(s).replace(/[^A-Z0-9"]/g, '');
}

function isBlankValue(val: string | undefined | null): boolean {
  if (!val) return true;
  const t = val.trim();
  return !t || t === '-' || t === '—' || /^(n\/?a|nil|tbd|refer\s*spec|as\s*per\s*spec)$/i.test(t);
}

const DN_TO_INCH: Record<number, string> = {
  8: '1/4"',
  10: '3/8"',
  15: '1/2"',
  20: '3/4"',
  25: '1"',
  32: '1-1/4"',
  40: '1-1/2"',
  50: '2"',
  65: '2-1/2"',
  80: '3"',
  100: '4"',
  125: '5"',
  150: '6"',
  200: '8"',
  250: '10"',
  300: '12"',
  350: '14"',
  400: '16"',
  450: '18"',
  500: '20"',
  550: '22"',
  600: '24"',
  650: '26"',
  700: '28"',
  750: '30"',
  800: '32"',
  850: '34"',
  900: '36"',
  950: '38"',
  1000: '40"',
  1050: '42"',
  1100: '44"',
  1150: '46"',
  1200: '48"',
  1300: '52"',
  1350: '54"',
  1400: '56"',
  1500: '60"',
  1600: '64"',
  1800: '72"',
  2000: '80"',
  2100: '84"',
  2400: '96"',
};

function getClosestEntries(
  table: readonly CodifierEntry[],
  input: string,
  limit = 3
): string[] {
  const qTokens = norm(input)
    .split(/[^A-Z0-9]+/)
    .filter((t) => t.length >= 2);
  if (qTokens.length === 0) return [];
  const scored = table
    .map(([code, desc]) => {
      const d = norm(desc);
      let score = 0;
      for (const tok of qTokens) {
        if (d.includes(tok)) score += 2;
      }
      if (d.includes(norm(input))) score += 4;
      return { label: `${code}=${desc}`, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
  return scored.map((x) => x.label);
}

function findByExactCode(
  table: readonly CodifierEntry[],
  code: string
): CodifierEntry | undefined {
  return table.find(([c]) => c === code);
}

function findByExactOrCompactDesc(
  table: readonly CodifierEntry[],
  candidate: string
): CodifierEntry[] {
  const n = norm(candidate);
  const c = compact(candidate);
  if (!n) return [];
  const exact = table.filter(([, desc]) => norm(desc) === n);
  if (exact.length > 0) return exact;
  return table.filter(([, desc]) => compact(desc) === c);
}

function findByContains(
  table: readonly CodifierEntry[],
  substr: string
): CodifierEntry | undefined {
  const n = norm(substr);
  if (!n) return undefined;
  return table.find(([, desc]) => norm(desc) === n) || table.find(([, desc]) => norm(desc).includes(n));
}

function makeSegment(
  meta: CodifierSegmentMeta,
  inputValue: string,
  entry: CodifierEntry | undefined,
  source: SegmentMatchResult['source'],
  extra?: Partial<SegmentMatchResult>
): SegmentMatchResult {
  return {
    key: meta.key,
    label: meta.label,
    inputValue,
    matchedEntry: entry ? entry[1] : '',
    code: entry ? entry[0] : '',
    source,
    ...extra,
  };
}

function resolveWithTable(
  meta: CodifierSegmentMeta,
  input: string,
  aliases: Array<{ match: RegExp; code: string }>,
  exactCheck = true
): SegmentMatchResult {
  const table = VTI_FG_TABLES[meta.key];
  const raw = (input || '').trim();
  if (isBlankValue(raw)) {
    if (meta.naCode) {
      const na = findByExactCode(table, meta.naCode);
      return makeSegment(meta, '(not specified)', na, 'na_missing');
    }
    return makeSegment(meta, '(not specified)', undefined, 'unmapped', {
      suggestions: getClosestEntries(table, meta.label),
    });
  }

  // Exact match against table description (check conflicts first)
  if (exactCheck) {
    const exactHits = findByExactOrCompactDesc(table, raw);
    if (exactHits.length > 1) {
      return {
        key: meta.key,
        label: meta.label,
        inputValue: raw,
        matchedEntry: exactHits[0][1],
        code: '',
        source: 'conflict',
        conflictCodes: exactHits.map(([c]) => c),
      };
    }
    if (exactHits.length === 1) {
      const conflictKey = `${meta.key}:${exactHits[0][1]}`;
      if (VTI_FG_CONFLICTS[conflictKey]) {
        return {
          key: meta.key,
          label: meta.label,
          inputValue: raw,
          matchedEntry: exactHits[0][1],
          code: '',
          source: 'conflict',
          conflictCodes: VTI_FG_CONFLICTS[conflictKey],
        };
      }
      return makeSegment(meta, raw, exactHits[0], 'exact');
    }
  }

  // Ordered spelling-variant aliases
  for (const rule of aliases) {
    if (rule.match.test(raw)) {
      const hit = findByExactCode(table, rule.code);
      if (hit) {
        const conflictKey = `${meta.key}:${hit[1]}`;
        if (VTI_FG_CONFLICTS[conflictKey]) {
          return {
            key: meta.key,
            label: meta.label,
            inputValue: raw,
            matchedEntry: hit[1],
            code: '',
            source: 'conflict',
            conflictCodes: VTI_FG_CONFLICTS[conflictKey],
          };
        }
        return makeSegment(meta, raw, hit, 'alias');
      }
    }
  }

  return makeSegment(meta, raw, undefined, 'unmapped', {
    suggestions: getClosestEntries(table, raw),
  });
}

function matchValveType(
  family: ValveFamily,
  valveType: string,
  extraText: string
): SegmentMatchResult {
  const meta = VTI_FG_SEGMENTS[0];
  const table = VTI_FG_TABLES.valveType;
  const raw = (valveType || '').trim();
  const blob = `${raw} ${extraText}`.toUpperCase();

  if (family === 'SLUICE_GATE') {
    return makeSegment(meta, raw || 'SLUICE GATE', undefined, 'unmapped', {
      suggestions: ['A01=GTV OS&Y BB Rising Stem FB', 'A12=Knife Edge GTV Metal Seat', 'A15=Sliding GTV Fabricated'],
    });
  }

  // Direct match against table
  const exact = findByExactOrCompactDesc(table, raw);
  if (exact.length === 1) {
    return makeSegment(meta, raw, exact[0], 'exact');
  }

  const pick = (code: string, source: 'alias' | 'exact' = 'alias') =>
    makeSegment(meta, raw || family, findByExactCode(table, code), source);

  if (family === 'GATE' || /\bGATE\b|\bGTV\b/i.test(blob)) {
    if (/KNIFE\s*EDGE/i.test(blob)) {
      if (/FAB/i.test(blob)) return pick('A14');
      if (/SOFT|ELASTOMER|EPDM|PTFE|RESILIENT/i.test(blob)) return pick('A13');
      return pick('A12');
    }
    if (/RESILIENT/i.test(blob)) return pick('A09');
    if (/EXT(?:ENSION|ENDED)?\s*BONNET/i.test(blob)) return pick('A08');
    if (/PARALLEL\s*SLIDE/i.test(blob)) return pick('A07');
    if (/DOUBLE\s*DISC/i.test(blob)) return /FAB/i.test(blob) ? pick('A11') : pick('A10');
    if (/SLIDING/i.test(blob)) return pick('A15');
    if (/PRESSURE\s*SEAL|\bPSB\b/i.test(blob)) return pick('A06');
    if (/NON[\s-]*RISING|\bNRS\b/i.test(blob)) return pick('A03');
    if (/WELD(?:ED)?\s*BONNET|\bWB\b/i.test(blob)) return /REDUC|\bRB\b/i.test(blob) ? pick('A05') : pick('A04');
    if (/REDUC|\bRB\b/i.test(blob)) return pick('A02');
    return pick('A01');
  }

  if (family === 'GLOBE' || /\bGLOBE\b|\bGBV\b/i.test(blob)) {
    if (/CONTROL/i.test(blob)) return pick('B08');
    if (/EXT(?:ENSION|ENDED)?\s*BONNET/i.test(blob)) return pick('B05');
    if (/\bY[\s-]*TYPE|\bY[\s-]*PATTERN/i.test(blob)) {
      if (/PRESSURE\s*SEAL|\bPSB\b/i.test(blob)) return pick('B07');
      if (/WELD(?:ED)?\s*BONNET|\bWB\b/i.test(blob)) return pick('B06');
      return pick('B04');
    }
    if (/PRESSURE\s*SEAL|\bPSB\b/i.test(blob)) return pick('B03');
    if (/WELD(?:ED)?\s*BONNET|\bWB\b/i.test(blob)) return pick('B02');
    return pick('B01');
  }

  if (family === 'BALL' || /\bBALL\b|\bBLV\b/i.test(blob)) {
    const isMetal = /METAL\s*SEAT/i.test(blob);
    const isTrunnion = /TRUNNION|\bTRUN\b|\bTMBV\b/i.test(blob);
    const is3Pc = /3[\s-]*(?:PC|PIECE)/i.test(blob);
    const is1Pc = /1[\s-]*(?:PC|PIECE)/i.test(blob);
    const isReduced = /REDUC|\bRB\b/i.test(blob);
    if (isTrunnion) {
      if (isMetal) return is3Pc ? pick('C07') : pick('C06');
      if (is3Pc) return pick('C05');
      return pick('C10');
    }
    if (is1Pc) return pick('C01');
    if (is3Pc) return isReduced ? pick('C03') : pick('C03');
    return pick('C02');
  }

  if (family === 'CHECK' || /\bCHECK\b|\bNRV\b|\bSCV\b|\bDPCV\b/i.test(blob)) {
    if (/DUAL\s*PLATE|\bDPCV\b/i.test(blob)) {
      if (/LUG/i.test(blob)) return pick('D11');
      if (/FLANG/i.test(blob)) return pick('D10');
      if (/SOLID/i.test(blob)) return pick('D12');
      return pick('D09');
    }
    if (/SINGLE\s*PLATE/i.test(blob)) return pick('D08');
    if (/NON[\s-]*SLAM/i.test(blob)) return pick('D07');
    if (/DASHPOT/i.test(blob)) return pick('D13');
    if (/FAB/i.test(blob)) return pick('D14');
    if (/PISTON|LIFT/i.test(blob)) {
      if (/PRESSURE\s*SEAL/i.test(blob)) return pick('D06');
      if (/WELD/i.test(blob)) return pick('D04');
      return pick('D02');
    }
    if (/PRESSURE\s*SEAL/i.test(blob)) return pick('D05');
    if (/WELD/i.test(blob)) return pick('D03');
    return pick('D01');
  }

  if (family === 'BFV' || /BUTTERFLY|\bBFV\b/i.test(blob)) {
    if (/TRIPLE\s*OFF?S?ET/i.test(blob)) return pick('E04');
    if (/DOUBLE\s*OFF?S?ET/i.test(blob)) return /FAB/i.test(blob) ? pick('E05') : pick('E03');
    if (/DAMPER/i.test(blob)) return pick('E07');
    if (/TWO\s*LEVER/i.test(blob)) return pick('E06');
    if (/SPLIT\s*BODY/i.test(blob)) return pick('E02');
    return pick('E01');
  }

  if (family === 'PLUG' || /\bPLUG\b|\bPLV\b/i.test(blob)) {
    if (/PRESSURE\s*BALANC/i.test(blob)) return pick('F03');
    if (/NON[\s-]*LUB|SLEEVE/i.test(blob)) return pick('F02');
    return pick('F01');
  }

  return makeSegment(meta, raw, undefined, 'unmapped', {
    suggestions: getClosestEntries(table, raw),
  });
}

function matchSize(rawSize: string): SegmentMatchResult {
  const meta = VTI_FG_SEGMENTS[1];
  const table = VTI_FG_TABLES.size;
  const raw = (rawSize || '').trim();
  if (isBlankValue(raw)) {
    return makeSegment(meta, '(not specified)', findByExactCode(table, 'G0'), 'na_missing');
  }

  // Exact match
  const exact = findByExactOrCompactDesc(table, raw);
  if (exact.length === 1) return makeSegment(meta, raw, exact[0], 'exact');

  const n = norm(raw)
    .replace(/\bINCHES\b|\bINCH\b|\bIN\.?\b/g, '"')
    .replace(/\s*"/g, '"')
    .trim();

  // Try direct normalized inch (e.g. '2"', '1 1/2"' -> '1-1/2"')
  const inchNorm = n.replace(/(\d)\s+(\d\/\d)/g, '$1-$2');
  const inchHit = findByExactOrCompactDesc(table, inchNorm);
  if (inchHit.length === 1) return makeSegment(meta, raw, inchHit[0], 'alias');

  // Rectangular sizes (e.g., "600 x 600 mm" -> "600x600")
  const rectMatch = n.match(/(\d{2,4})\s*(?:MM)?\s*X\s*(\d{2,4})\s*(?:MM)?/i);
  if (rectMatch) {
    const c1 = `${rectMatch[1]}X${rectMatch[2]}`;
    const c2 = `${rectMatch[1]}MMX${rectMatch[2]}MM`;
    const rHit = table.find(([, d]) => compact(d) === c1 || compact(d) === c2);
    if (rHit) return makeSegment(meta, raw, rHit, 'alias');
  }

  // DN / NB / mm numeric lookup -> check exact mm entry first, then standard DN-to-inch mapping
  const numMatch = n.match(/^(?:DN|NB)?\s*(\d+(?:\.\d+)?)\s*(MM|")?$/i);
  if (numMatch) {
    const num = Number(numMatch[1]);
    const unit = (numMatch[2] || '').toUpperCase();
    if (unit === '"') {
      const h = table.find(([, d]) => norm(d) === `${numMatch[1]}"`);
      if (h) return makeSegment(meta, raw, h, 'alias');
    }
    const mmHit = table.find(([, d]) => norm(d) === `${numMatch[1]}MM` || norm(d) === `${numMatch[1]} MM`);
    if (mmHit && unit === 'MM') {
      // Only prefer mm entry if DN-to-inch isn't explicitly standard, or keep exact mm when present
      return makeSegment(meta, raw, mmHit, 'alias');
    }
    const inchStr = DN_TO_INCH[num];
    if (inchStr) {
      const h = table.find(([, d]) => norm(d) === inchStr);
      if (h) return makeSegment(meta, raw, h, 'alias');
    }
    if (mmHit) return makeSegment(meta, raw, mmHit, 'alias');
  }

  return makeSegment(meta, raw, undefined, 'unmapped', {
    suggestions: getClosestEntries(table, raw),
  });
}

function matchClass(rawClass: string): SegmentMatchResult {
  const meta = VTI_FG_SEGMENTS[2];
  return resolveWithTable(meta, rawClass, [
    { match: /^(?:CL\.?|CLASS)?\s*125\s*#?$/i, code: 'C1' },
    { match: /^(?:CL\.?|CLASS)?\s*150\s*#?$/i, code: 'C2' },
    { match: /^(?:CL\.?|CLASS)?\s*300\s*#?$/i, code: 'C3' },
    { match: /^(?:CL\.?|CLASS)?\s*400\s*#?$/i, code: 'C4' },
    { match: /^(?:CL\.?|CLASS)?\s*600\s*#?$/i, code: 'C5' },
    { match: /^(?:CL\.?|CLASS)?\s*800\s*#?$/i, code: 'C6' },
    { match: /^(?:CL\.?|CLASS)?\s*900\s*#?$/i, code: 'C7' },
    { match: /^(?:CL\.?|CLASS)?\s*1500\s*#?$/i, code: 'C8' },
    { match: /^(?:CL\.?|CLASS)?\s*2500\s*#?$/i, code: 'C9' },
    { match: /^(?:CL\.?|CLASS)?\s*3000\s*#?$/i, code: 'L0' },
    { match: /^(?:CL\.?|CLASS)?\s*3500\s*#?$/i, code: 'L1' },
    { match: /^(?:CL\.?|CLASS)?\s*4500\s*#?$/i, code: 'L2' },
    { match: /^PN\s*1$/i, code: 'L6' },
    { match: /^PN\s*2\.5$/i, code: 'L7' },
    { match: /^PN\s*6$/i, code: 'L8' },
    { match: /^PN\s*10$/i, code: 'L9' },
    { match: /^PN\s*16$/i, code: 'S0' },
    { match: /^PN\s*20$/i, code: 'S1' },
    { match: /^PN\s*25$/i, code: 'S2' },
    { match: /^PN\s*32$/i, code: 'S3' },
    { match: /^PN\s*2$/i, code: 'S4' },
    { match: /^PN\s*50$/i, code: 'S5' },
    { match: /^PN\s*60$/i, code: 'S6' },
  ]);
}

function matchEnds(rawEnds: string): SegmentMatchResult {
  const meta = VTI_FG_SEGMENTS[3];
  return resolveWithTable(meta, rawEnds, [
    { match: /FLANGED.*B16\.5.*\bRF\b|ASME\s*B16\.5\s*RF|\bRF\s*FLANG/i, code: 'E1' },
    { match: /FLANGED.*B16\.5.*\bFF\b|ASME\s*B16\.5\s*FF|\bFF\s*FLANG/i, code: 'E2' },
    { match: /B16\.47.*(?:SR|SER(?:IES)?)\s*\.?\s*A/i, code: 'E3' },
    { match: /B16\.47.*(?:SR|SER(?:IES)?)\s*\.?\s*B/i, code: 'E4' },
    { match: /AWWA\s*C207/i, code: 'E5' },
    { match: /\bRTJ\b/i, code: 'E6' },
    { match: /EN\s*1092/i, code: 'E7' },
    { match: /IS\s*6392/i, code: 'E8' },
    { match: /BS\s*10.*TABLE\s*D/i, code: 'E9' },
    { match: /BS\s*10.*TABLE\s*E/i, code: 'N0' },
    { match: /SOCKET\s*WELD|\bSW\b/i, code: 'N4' },
    { match: /NPT[\s-]*F|SCREWED.*NPT|F?NPT/i, code: 'N6' },
    { match: /BSP[\s-]*F|SCREWED.*BSP/i, code: 'N7' },
    { match: /\bBW\b.*SCH\s*10/i, code: 'D2' },
    { match: /\bBW\b.*SCH\s*20/i, code: 'D4' },
    { match: /\bBW\b.*SCH\s*30/i, code: 'D6' },
    { match: /\bBW\b.*SCH\s*40.*PUP\s*PIECE/i, code: 'D9' },
    { match: /\bBW\b.*SCH\s*60/i, code: 'S0' },
    { match: /\bBW\b.*SCH\s*80/i, code: 'S2' },
    { match: /\bBW\b.*SCH\s*100/i, code: 'S4' },
    { match: /\bBW\b.*SCH\s*120/i, code: 'S6' },
    { match: /\bBW\b.*SCH\s*160/i, code: 'S8' },
    { match: /\bBW\b.*SCH\s*XXS/i, code: 'Q2' },
    { match: /\bBW\b.*SCH\s*XS/i, code: 'Q0' },
    { match: /^LUG(?:GED)?$/i, code: 'Q4' },
    { match: /WAFER.*LUG/i, code: 'R8' },
    { match: /WAFER.*B16\.47.*(?:SR|SER(?:IES)?)\s*\.?\s*A/i, code: 'Q6' },
    { match: /WAFER.*B16\.47.*(?:SR|SER(?:IES)?)\s*\.?\s*B/i, code: 'Q8' },
    { match: /WAFER.*B16\.5/i, code: 'Q5' },
    { match: /WAFER.*IS\s*6392/i, code: 'Q7' },
    { match: /WAFER.*AWWA\s*207/i, code: 'Q9' },
    { match: /\bFLANGED\b.*\bRF\b/i, code: 'E1' },
    { match: /\bFLANGED\b.*\bFF\b/i, code: 'E2' },
  ]);
}

function matchBodyMaterial(rawBody: string): SegmentMatchResult {
  const meta = VTI_FG_SEGMENTS[4];
  return resolveWithTable(meta, rawBody, [
    { match: /\bA105N\b/i, code: 'B0' },
    { match: /\bA105\b/i, code: 'B1' },
    { match: /\bWCB\b/i, code: 'B2' },
    { match: /\bWCC\b/i, code: 'B3' },
    { match: /\bWC6\b/i, code: 'B4' },
    { match: /\bWC9\b/i, code: 'B5' },
    { match: /\bLF2\b/i, code: 'B6' },
    { match: /\bLCB\b/i, code: 'B7' },
    { match: /\bLCC\b/i, code: 'B8' },
    { match: /\bIS\s*2062\b/i, code: 'B9' },
    { match: /\bF11\b/i, code: 'O0' },
    { match: /\bF22\b/i, code: 'O1' },
    { match: /\bCF8C\b/i, code: 'O6' },
    { match: /\bCN7M\b/i, code: 'O7' },
    { match: /\bCF8M\b/i, code: 'D1' },
    { match: /\bCF8\b/i, code: 'D0' },
    { match: /\bCF3M\b/i, code: 'O9' },
    { match: /\bCF3\b/i, code: 'O8' },
    { match: /\bCA15\b/i, code: 'O5' },
    { match: /\bC12A\b/i, code: 'O4' },
    { match: /\bC12\b/i, code: 'O3' },
    { match: /\bC5\b/i, code: 'O2' },
    { match: /\bFG\s*200\b/i, code: 'E5' },
    { match: /\bFG\s*220\b/i, code: 'E6' },
    { match: /\bFG\s*260\b/i, code: 'E7' },
    { match: /\bGGG[\s-]*40\b/i, code: 'J1' },
    { match: /A536.*60[\s-]*40[\s-]*18/i, code: 'E9' },
    { match: /A536.*65[\s-]*45[\s-]*12/i, code: 'F0' },
    { match: /A395.*60[\s-]*40[\s-]*18/i, code: 'F1' },
    { match: /GUN\s*METAL|C83600/i, code: 'F3' },
    { match: /AL\.?\s*BRONZE|C95800/i, code: 'F4' },
  ]);
}

function matchSeat(rawSeat: string): SegmentMatchResult {
  const meta = VTI_FG_SEGMENTS[5];
  // Check common entries first safely by verifying exact code lookup
  const table = VTI_FG_TABLES.seat;
  const resolveByDesc = (re: RegExp, targetDesc: string) => {
    const hit = findByContains(table, targetDesc);
    return hit ? { match: re, code: hit[0] } : null;
  };
  const aliases = [
    { match: /13\s*%\s*CR.*STELLIT/i, code: 'U6' },
    { match: /^13\s*%\s*CR\.?(?:\s*STEEL)?$/i, code: 'S1' },
    { match: /STELLITE\s*12|STL[\s-]*12/i, code: 'S3' },
    { match: /STELLIT(?:E|ED)?(?:\s*6)?|STL[\s-]*6/i, code: 'S2' },
    { match: /A105\s*\+\s*13\s*%\s*CR/i, code: 'S4' },
    { match: /^SILICONE?$/i, code: 'S5' },
    { match: /\bR[\s-]*PTFE\b|\bRTFE\b/i, code: 'S7' },
    { match: /\bPTFE\b/i, code: 'S6' },
    { match: /\bEPDM\b/i, code: 'S8' },
    { match: /\bNITRILE\b|\bNBR\b|BUNA[\s-]*N/i, code: 'S9' },
    { match: /\bVITON\b|\bFKM\b/i, code: 'E0' },
    { match: /\bPEEK\b/i, code: 'E5' },
    { match: /SS\s*316L?\s*\+\s*GRAPHITE/i, code: /316L/i.test(rawSeat) ? 'T2' : 'T0' },
    { match: /^SS\s*316L$/i, code: 'U3' },
    { match: /^(?:AISI\s*)?SS\s*316$/i, code: 'U2' },
    resolveByDesc(/\bNEOPRENE\b/i, 'NEOPRENE'),
    resolveByDesc(/\bDEVLON\b/i, 'DEVLON'),
    resolveByDesc(/\bNYLON\b/i, 'NYLON'),
  ].filter(Boolean) as Array<{ match: RegExp; code: string }>;

  return resolveWithTable(meta, rawSeat, aliases);
}

function matchObturator(rawObt: string): SegmentMatchResult {
  const meta = VTI_FG_SEGMENTS[6];
  return resolveWithTable(meta, rawObt, [
    { match: /^(?:AISI\s*)?SS\s*316$/i, code: 'G6' }, // triggers known conflict G6 / BS!
    { match: /^(?:AISI\s*)?SS\s*316L$/i, code: 'G7' },
    { match: /^13\s*%\s*CR\.?(?:\s*\/\s*CA15)?$/i, code: 'A1' },
    { match: /A105\s*\+\s*13\s*%\s*CR/i, code: 'A2' },
    { match: /WCB\s*\+\s*13\s*%\s*CR/i, code: 'A3' },
    { match: /\bCF8M\b.*\bST(?:ELLITE)?\s*6\b/i, code: 'C7' },
    { match: /\bCF8\b.*\bST(?:ELLITE)?\s*6\b/i, code: 'C6' },
    { match: /\bCF3M\b.*\bST(?:ELLITE)?\s*6\b/i, code: 'C5' },
    { match: /\bCF3\b.*\bST(?:ELLITE)?\s*6\b/i, code: 'C4' },
    { match: /\bCF8C\b/i, code: 'B5' },
    { match: /\bCF8M\b/i, code: 'C0' },
    { match: /\bCF8\b/i, code: 'B9' },
    { match: /\bCF3M\b/i, code: 'B8' },
    { match: /\bCF3\b/i, code: 'B7' },
    { match: /^(?:AISI\s*)?SS\s*304L$/i, code: 'G5' },
    { match: /^(?:AISI\s*)?SS\s*304$/i, code: 'G4' },
    { match: /^(?:AISI\s*)?SS\s*410$/i, code: 'J3' },
    { match: /\bF316L\b/i, code: 'D3' },
    { match: /\bF316\b/i, code: 'D2' },
    { match: /\b316\b.*STL/i, code: 'M0' },
    { match: /\b316L\b.*STL/i, code: 'I1' },
  ]);
}

function matchShaftStem(rawShaft: string): SegmentMatchResult {
  const meta = VTI_FG_SEGMENTS[7];
  return resolveWithTable(meta, rawShaft, [
    { match: /\bF316L\b/i, code: 'A2' },
    { match: /\bF316\b/i, code: 'A1' },
    { match: /\bF304L\b/i, code: 'A4' },
    { match: /\bF304\b/i, code: 'A3' },
    { match: /\bA479\b.*\b316L\b/i, code: 'A6' },
    { match: /\bA479\b.*\b316\b/i, code: 'A5' },
    { match: /\bA479\b.*\b304L\b/i, code: 'A8' },
    { match: /\bA479\b.*\b304\b/i, code: 'A7' },
    { match: /\bA479\b.*\b410\b/i, code: 'A9' },
    { match: /\b410\b/i, code: 'B4' },
    { match: /\b316L\b/i, code: 'B1' },
    { match: /\b316\b/i, code: 'B0' },
    { match: /\b304L\b/i, code: 'B3' },
    { match: /\b304\b/i, code: 'B2' },
    { match: /17[\s-]*4\s*PH/i, code: 'D3' },
    { match: /MONEL\s*K500/i, code: 'C9' },
    { match: /MONEL\s*400/i, code: 'C8' },
    { match: /\bF6A\b/i, code: 'D6' },
  ]);
}

function matchOperation(rawOp: string): SegmentMatchResult {
  const meta = VTI_FG_SEGMENTS[11];
  return resolveWithTable(meta, rawOp, [
    { match: /BARE\s*STEM/i, code: 'O1' },
    { match: /\bLEVER\b|\bWRENCH\b/i, code: 'O2' },
    { match: /HAND[\s-]*WHEEL/i, code: 'O3' },
    { match: /GEAR\s*(?:BOX|OPERAT)|WORM\s*GEAR|BEVEL\s*GEAR/i, code: 'O4' },
    { match: /PNEUMATIC.*F\s*(?:TO|\/)\s*C/i, code: 'O5' },
    { match: /PNEUMATIC.*F\s*(?:TO|\/)\s*O/i, code: 'O6' },
    { match: /PNEUMATIC.*(?:DA|DOUBLE\s*ACT|STAY\s*PUT)/i, code: 'O7' },
    { match: /HYDRAULIC/i, code: 'R3' },
    { match: /GAS\s*OVER\s*OIL/i, code: 'R4' },
  ]);
}

function extractInlinePacking(text: string): string {
  const m = text.match(/\b(RPTFE|PTFE|GRAPHITE|TEFLON|VITON|EPDM|PEEK|CNAF|CAF|NYLON|NITRILE)\s*PACKING\b|\bPACKING\s*[:=-]\s*([^,;|]+)/i);
  return (m?.[1] || m?.[2] || '').trim();
}

function extractInlineGasket(text: string): string {
  const m = text.match(/\b(SPW\s*SS\s*304\s*\+\s*GRAPHITE|SPW\s*SS\s*316\s*\+\s*GRAPHITE|SPIRAL\s*WOUND|PTFE|RPTFE|GRAPHITE)\s*GASKET\b|\bGASKET\s*[:=-]\s*([^,;|]+)/i);
  return (m?.[1] || m?.[2] || '').trim();
}

function extractInlineFasteners(text: string): string {
  const m = text.match(/\b(B7M\s*\/\s*2HM|B7\s*\/\s*2H|B8M\s*\/\s*8M|B8\s*\/\s*8|L7\s*\/\s*4|ASTM\s*A193[^,;|]+)\b|\bFASTENERS?\s*[:=-]\s*([^,;|]+)/i);
  return (m?.[1] || m?.[2] || '').trim();
}

function extractInlineSpecialReq(text: string): string {
  const hasIbr = /\bIBR\b/i.test(text);
  const hasLock = /\bLOCKING\b/i.test(text);
  const hasRt100 = /\b100\s*%\s*RT\b|\bRT\s*100\s*%/i.test(text);
  const hasRt10 = /\b10\s*%\s*RT\b|\bRT\s*10\s*%/i.test(text);
  if (hasIbr && hasLock) return 'LOCKING + IBR';
  if (hasIbr && hasRt100) return 'IBR+ 100% RT';
  if (hasIbr && hasRt10) return 'IBR + 10% RT';
  if (/API\s*607/i.test(text)) return 'FIRE SAFE TEST AS PER API 607';
  if (/API\s*6FA/i.test(text)) return 'FIRE SAFE TEST AS PER API 6FA';
  if (/API\s*6FD/i.test(text)) return 'FIRE SAFE TEST AS PER API 6FD';
  if (/ISO\s*10497/i.test(text)) return 'FIRE SAFE TEST AS PER ISO 10497';
  if (hasIbr) return 'IBR CERTIFICATION';
  if (hasLock) return 'LOCKING ARRNGEMENT';
  if (hasRt100) return 'RT 100%';
  if (/RT\s*50\s*%|50\s*%\s*RT/i.test(text)) return 'RT 50%';
  if (/RT\s*20\s*%|20\s*%\s*RT/i.test(text)) return 'RT 20%';
  if (hasRt10) return 'RT 10%';
  if (/HELIUM\s*TEST/i.test(text)) return 'HELIUM TEST';
  return '';
}

function matchPacking(raw: string): SegmentMatchResult {
  return resolveWithTable(VTI_FG_SEGMENTS[8], raw, [
    { match: /\bRPTFE\b/i, code: 'P2' },
    { match: /\bPTFE\b/i, code: 'P1' },
    { match: /\bGRAPHITE\b/i, code: 'P9' },
    { match: /\bTEFLON\b/i, code: 'P3' },
    { match: /\bEPDM\b/i, code: 'P7' },
    { match: /\bVITON\b/i, code: 'P8' },
    { match: /\bPEEK\b/i, code: 'R1' },
    { match: /\bCNAF\b/i, code: 'P4' },
    { match: /\bCAF\b/i, code: 'P5' },
  ]);
}

function matchGasket(raw: string): SegmentMatchResult {
  return resolveWithTable(VTI_FG_SEGMENTS[9], raw, [
    { match: /SPW.*304.*GRAPHITE|SPIRAL\s*WOUND.*304/i, code: 'K1' },
    { match: /\bRPTFE\b/i, code: 'G2' },
    { match: /\bPTFE\b/i, code: 'G1' },
    { match: /\bTEFLON\b/i, code: 'G3' },
  ]);
}

function matchFasteners(raw: string): SegmentMatchResult {
  return resolveWithTable(VTI_FG_SEGMENTS[10], raw, [
    { match: /B7M.*2HM/i, code: 'F2' },
    { match: /B7.*2H/i, code: 'F1' },
    { match: /B8M.*8M/i, code: 'F4' },
    { match: /B8.*8/i, code: 'F3' },
    { match: /L7.*4/i, code: 'F8' },
    { match: /B16.*4/i, code: 'G0' },
    { match: /\bB7M\b/i, code: 'G2' },
    { match: /\bB7\b/i, code: 'G1' },
    { match: /\bB8M\b/i, code: 'G4' },
    { match: /\bB8\b/i, code: 'G3' },
  ]);
}

function matchDesignStd(raw: string): SegmentMatchResult {
  return resolveWithTable(VTI_FG_SEGMENTS[14], raw, [
    { match: /API\s*609|EN\s*593|BS\s*5155/i, code: 'A' },
    { match: /API\s*6D/i, code: 'B' },
    { match: /API\s*600/i, code: 'C' },
    { match: /BS\s*1868/i, code: 'D' },
    { match: /BS\s*1873|API\s*623/i, code: 'E' },
    { match: /API\s*602/i, code: 'F' },
    { match: /API\s*594/i, code: 'G' },
    { match: /ISO\s*17292/i, code: 'H' },
    { match: /AWWA\s*C516/i, code: 'I' },
    { match: /IS\s*778/i, code: 'J' },
    { match: /IS\s*14846/i, code: 'K' },
    { match: /BS\s*5352/i, code: 'L' },
    { match: /MSS[\s-]*SP[\s-]*81/i, code: 'M' },
    { match: /MSS[\s-]*SP[\s-]*67/i, code: 'N' },
    { match: /MSS[\s-]*SP[\s-]*88/i, code: 'O' },
    { match: /ASME\s*B16\.34/i, code: 'P' },
    { match: /AWWA\s*C504/i, code: 'R' },
    { match: /API\s*599/i, code: 'T' },
    { match: /BS\s*5351/i, code: 'U' },
    { match: /API\s*608/i, code: '6' },
    { match: /IS\s*13095/i, code: '8' },
  ]);
}

function matchTestingStd(raw: string): SegmentMatchResult {
  return resolveWithTable(VTI_FG_SEGMENTS[15], raw, [
    { match: /API\s*598/i, code: '1' },
    { match: /EN\s*12266/i, code: '2' },
    { match: /API\s*6D/i, code: '3' },
    { match: /ASME\s*B16\.34/i, code: '4' },
    { match: /MSS[\s-]*SP[\s-]*151/i, code: '5' },
    { match: /BS\s*6755/i, code: '6' },
    { match: /IS\s*778/i, code: '7' },
    { match: /MSS[\s-]*SP[\s-]*61/i, code: '8' },
    { match: /MSS[\s-]*SP[\s-]*81/i, code: '9' },
    { match: /AWWA\s*C504/i, code: 'A' },
    { match: /IS\s*14846/i, code: 'G' },
    { match: /IS\s*13095/i, code: 'N' },
    { match: /IS\s*5312/i, code: 'P' },
    { match: /ISO\s*5208/i, code: 'Q' },
  ]);
}

function matchSpecialReq(raw: string): SegmentMatchResult {
  return resolveWithTable(VTI_FG_SEGMENTS[16], raw, [
    { match: /LOCKING\s*\+\s*IBR/i, code: 'E' },
    { match: /IBR.*100\s*%\s*RT/i, code: 'M' },
    { match: /IBR.*10\s*%\s*RT/i, code: 'I' },
    { match: /API\s*6FA/i, code: '4' },
    { match: /API\s*607/i, code: 'F' },
    { match: /ISO\s*10497/i, code: 'G' },
    { match: /API\s*6FD/i, code: 'H' },
    { match: /IBR/i, code: '3' },
    { match: /LOCKING/i, code: '2' },
    { match: /RT\s*100%|100%\s*RT/i, code: '8' },
    { match: /RT\s*50%|50%\s*RT/i, code: '7' },
    { match: /RT\s*20%|20%\s*RT/i, code: '6' },
    { match: /RT\s*10%|10%\s*RT/i, code: '5' },
    { match: /HELIUM/i, code: '9' },
  ]);
}

export type CodifiableLineItem = Pick<
  ValveLineItem,
  | 'family'
  | 'valveType'
  | 'size'
  | 'ratingClass'
  | 'endConnection'
  | 'bodyCover'
  | 'trimPrimary'
  | 'trimSeat'
  | 'trimSecondary'
  | 'operation'
  | 'designStd'
  | 'testingStd'
  | 'additionalRequirement'
  | 'remarks'
  | 'isRegret'
>;

export function generateVtiCode(item: CodifiableLineItem): VtiCodificationResult {
  if (item.isRegret) {
    return {
      category: 'FG',
      code: '',
      expectedLength: VTI_FG_EXPECTED_LENGTH,
      actualLength: 0,
      status: 'REVIEW REQUIRED',
      segments: [],
      notes: ['Out-of-scope / REGRET item — no VTI FG code generated.'],
    };
  }

  const extraText = [item.additionalRequirement, item.remarks].filter(Boolean).join(' | ');
  const packingInput = extractInlinePacking(extraText);
  const gasketInput = extractInlineGasket(extraText);
  const fastenersInput = extractInlineFasteners(extraText);
  const specialInput = extractInlineSpecialReq(extraText);

  const segments: SegmentMatchResult[] = [
    matchValveType(item.family, item.valveType, extraText),
    matchSize(item.size),
    matchClass(item.ratingClass),
    matchEnds(item.endConnection),
    matchBodyMaterial(item.bodyCover),
    matchSeat(item.trimSeat),
    matchObturator(item.trimPrimary),
    matchShaftStem(item.family === 'PLUG' ? '' : item.trimSecondary),
    matchPacking(packingInput),
    matchGasket(gasketInput),
    matchFasteners(fastenersInput),
    matchOperation(item.operation),
    resolveWithTable(VTI_FG_SEGMENTS[12], '', []), // Design Temp
    resolveWithTable(VTI_FG_SEGMENTS[13], '', []), // Design Pressure
    matchDesignStd(item.designStd),
    matchTestingStd(item.testingStd),
    matchSpecialReq(specialInput),
  ];

  const notes: string[] = [];
  let hasUnmapped = false;
  let hasConflict = false;
  const naMissingLabels: string[] = [];

  for (const seg of segments) {
    if (seg.source === 'unmapped') {
      hasUnmapped = true;
      const hint = seg.suggestions?.length ? ` (closest: ${seg.suggestions.join(', ')})` : '';
      notes.push(`NEW CODE REQUIRED: ${seg.label} = "${seg.inputValue}"${hint}`);
    } else if (seg.source === 'conflict') {
      hasConflict = true;
      notes.push(
        `CONFLICT: ${seg.label} "${seg.matchedEntry}" has multiple VTI codes (${seg.conflictCodes?.join(' / ')})`
      );
    } else if (seg.source === 'na_missing') {
      naMissingLabels.push(seg.label);
    }
  }

  if (naMissingLabels.length > 0) {
    notes.push(`Defaulted to NA (not given): ${naMissingLabels.join(', ')}`);
  }

  const status: VtiCodeStatus = hasUnmapped
    ? 'NEW CODE REQUIRED'
    : hasConflict
      ? 'REVIEW REQUIRED'
      : naMissingLabels.length > 0
        ? 'REVIEW REQUIRED'
        : 'OK';

  // Never output a bogus/invented final code if an attribute is unmapped or conflicted.
  // For conflicts like AISI SS 316 (G6 / BS), leave code blank until reviewer picks explicitly.
  const canAssemble = !hasUnmapped && !hasConflict;
  const assembled = canAssemble ? `F${segments.map((s) => s.code).join('')}` : '';

  return {
    category: 'FG',
    code: assembled,
    expectedLength: VTI_FG_EXPECTED_LENGTH,
    actualLength: assembled.length,
    status,
    segments,
    notes,
  };
}

/**
 * Decodes a 31-character VTI FG code (prefix F) or 30-character Ready Valve code
 * (prefix V with one space in the Size slot) back into human-readable attributes.
 */
export function decodeVtiCode(rawInput: string): DecodedVtiCode | null {
  const raw = rawInput.trim();
  if (!raw) return null;

  const prefix = raw[0];
  if (prefix !== 'F' && prefix !== 'V') return null;

  const category: 'FG' | 'READY_VALVE' = prefix === 'V' ? 'READY_VALVE' : 'FG';
  const expectedLength =
    category === 'FG' ? VTI_FG_EXPECTED_LENGTH : VTI_READY_VALVE_EXPECTED_LENGTH;

  if (raw.length < 30 || raw.length > 32) return null;

  let cursor = 1;
  const segments: DecodedVtiSegment[] = [];
  const warnings: string[] = [];

  for (const meta of VTI_FG_SEGMENTS) {
    if (category === 'READY_VALVE' && meta.key === 'size') {
      if (raw[cursor] === ' ') {
        segments.push({
          key: meta.key,
          label: meta.label,
          code: ' ',
          description: '(omitted — Ready Valve)',
          isConflict: false,
        });
        cursor += 1;
        continue;
      }
      warnings.push('Ready Valve code normally contains a single space where Size would appear.');
      segments.push({
        key: meta.key,
        label: meta.label,
        code: '',
        description: '(omitted — Ready Valve)',
        isConflict: false,
      });
      continue;
    }

    const slice = raw.slice(cursor, cursor + meta.width);
    cursor += meta.width;
    const hit = findByExactCode(VTI_FG_TABLES[meta.key], slice);
    const conflictKey = hit ? `${meta.key}:${hit[1]}` : '';
    const isConflict = Boolean(conflictKey && VTI_FG_CONFLICTS[conflictKey]);

    if (!hit) {
      warnings.push(`Unknown code "${slice}" for ${meta.label}.`);
    } else if (isConflict) {
      warnings.push(
        `Conflict: ${meta.label} "${hit[1]}" appears under codes ${VTI_FG_CONFLICTS[conflictKey].join(' / ')}.`
      );
    }

    segments.push({
      key: meta.key,
      label: meta.label,
      code: slice,
      description: hit ? hit[1] : '<UNKNOWN CODE>',
      isConflict,
    });
  }

  if (raw.length !== expectedLength) {
    warnings.push(`Length mismatch: actual ${raw.length} vs expected ${expectedLength}.`);
  }

  return {
    category,
    rawCode: raw,
    expectedLength,
    actualLength: raw.length,
    segments,
    warnings,
  };
}

export function codifyLineItemFields(item: CodifiableLineItem): {
  vtiCode: string;
  vtiCodeStatus: VtiCodeStatus;
  vtiCodeNotes: string;
} {
  const res = generateVtiCode(item);
  return {
    vtiCode: res.code,
    vtiCodeStatus: res.status,
    vtiCodeNotes: res.notes.join(' | '),
  };
}

export function buildCodeWithOverrides(
  item: CodifiableLineItem,
  overrides: Partial<Record<CodifierSegmentKey, string>>
): VtiCodificationResult {
  const base = generateVtiCode(item);
  if (base.segments.length === 0) return base;

  const segments = base.segments.map((seg) => {
    const chosen = overrides[seg.key];
    if (!chosen) return seg;
    const hit = findByExactCode(VTI_FG_TABLES[seg.key], chosen);
    if (!hit) return seg;
    return {
      ...seg,
      code: hit[0],
      matchedEntry: hit[1],
      source: 'exact' as const,
      conflictCodes: undefined,
      suggestions: undefined,
    };
  });

  const notes: string[] = [];
  let hasUnmapped = false;
  let hasConflict = false;
  const naMissingLabels: string[] = [];
  for (const seg of segments) {
    if (seg.source === 'unmapped') {
      hasUnmapped = true;
      notes.push(`NEW CODE REQUIRED: ${seg.label} = "${seg.inputValue}"`);
    } else if (seg.source === 'conflict') {
      hasConflict = true;
      notes.push(
        `CONFLICT: ${seg.label} "${seg.matchedEntry}" has multiple VTI codes (${seg.conflictCodes?.join(' / ')})`
      );
    } else if (seg.source === 'na_missing') {
      naMissingLabels.push(seg.label);
    }
  }
  if (naMissingLabels.length > 0) {
    notes.push(`Defaulted to NA (not given): ${naMissingLabels.join(', ')}`);
  }

  const canAssemble = !hasUnmapped && !hasConflict;
  const code = canAssemble ? `F${segments.map((s) => s.code).join('')}` : '';
  const status: VtiCodeStatus = hasUnmapped
    ? 'NEW CODE REQUIRED'
    : hasConflict || naMissingLabels.length > 0
      ? 'REVIEW REQUIRED'
      : 'OK';

  return {
    category: 'FG',
    code,
    expectedLength: VTI_FG_EXPECTED_LENGTH,
    actualLength: code.length,
    status,
    segments,
    notes,
  };
}

