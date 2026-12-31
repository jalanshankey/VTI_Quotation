import {
  CompanyEntity,
  CommercialTerms,
  FamilyMeta,
  SignatoryProfile,
  ValveFamily,
  WorkspaceSettings,
} from '../types/vti';

export const FAMILY_ORDER: ValveFamily[] = [
  'BFV',
  'BALL',
  'CHECK',
  'GLOBE',
  'PLUG',
  'GATE',
  'SLUICE_GATE',
];

export const FAMILY_META: Record<ValveFamily, FamilyMeta> = {
  BFV: {
    code: 'BFV',
    suffix: 'A',
    label: 'Butterfly Valve',
    shortLabel: 'BFV',
    bodyLabel: 'BODY/COVER',
    trimPrimaryLabel: 'DISC',
    trimSeatLabel: 'SEAT',
    trimSecondaryLabel: 'SHAFT',
  },
  BALL: {
    code: 'BALL',
    suffix: 'B',
    label: 'Ball Valve',
    shortLabel: 'Ball',
    bodyLabel: 'BODY/COVER',
    trimPrimaryLabel: 'BALL',
    trimSeatLabel: 'SEAT',
    trimSecondaryLabel: 'SHAFT',
  },
  CHECK: {
    code: 'CHECK',
    suffix: 'C',
    label: 'Check / NRV Valve',
    shortLabel: 'Check',
    bodyLabel: 'BODY/COVER',
    trimPrimaryLabel: 'DISC',
    trimSeatLabel: 'SEAT',
    trimSecondaryLabel: 'HINGE',
  },
  GLOBE: {
    code: 'GLOBE',
    suffix: 'D',
    label: 'Globe Valve',
    shortLabel: 'Globe',
    bodyLabel: 'BODY/BONNET',
    trimPrimaryLabel: 'PLUG',
    trimSeatLabel: 'SEAT',
    trimSecondaryLabel: 'SHAFT',
  },
  PLUG: {
    code: 'PLUG',
    suffix: 'E',
    label: 'Plug Valve',
    shortLabel: 'Plug',
    bodyLabel: 'BODY/ADAPTOR',
    trimPrimaryLabel: 'PLUG',
    trimSeatLabel: 'SEAT',
    trimSecondaryLabel: null,
  },
  GATE: {
    code: 'GATE',
    suffix: 'F',
    label: 'Gate Valve',
    shortLabel: 'Gate',
    bodyLabel: 'BODY/BONNET',
    trimPrimaryLabel: 'WEDGE',
    trimSeatLabel: 'SEAT',
    trimSecondaryLabel: 'SHAFT',
  },
  SLUICE_GATE: {
    code: 'SLUICE_GATE',
    suffix: 'G',
    label: 'Sluice Gate',
    shortLabel: 'Sluice Gate',
    bodyLabel: 'FRAME / GATE MOC',
    trimPrimaryLabel: 'GATE LEAF',
    trimSeatLabel: 'SEAT / SEAL',
    trimSecondaryLabel: 'SPINDLE',
  },
};

export const DEFAULT_ENTITIES: CompanyEntity[] = [
  {
    id: 'vti-india',
    label: 'India (Taloja Plant 1)',
    companyName: 'VALVE TECH INDUSTRIES',
    tagline: '"Materials that Create Solutions"',
    regions: 'INDIA | UAE',
    worksLabel: 'Work Address',
    address:
      'Plot No. L-35, 36, 44, M.I.D.C., Taloja, Taluka Panvel, Dist. Raigad, Navi Mumbai - 410208, Maharashtra, India',
    phone: '+91-9115717371 / +91-9372201387',
    email: 'contact@vtivalves.com',
    website: 'www.vtivalves.com',
    defaultCurrency: 'INR',
    defaultTaxLabel: 'GST: 18% EXTRA',
    certifications: ['IBR Approved', 'TUV Austria', 'NSIC Certified Co.', 'CE'],
  },
  {
    id: 'vti-dubai',
    label: 'UAE (Dubai Branch)',
    companyName: 'VALVES OLIN TRADING LLC',
    tagline: 'Authorized International Branch of Valve-Tech Industries',
    regions: 'UAE | INDIA',
    worksLabel: 'Office Address',
    address:
      'Office 21, Ground Floor, RAG Global Business Hub, Al Hilal Bank Bldg, Al Nahda St, Al Qusais, Dubai, UAE',
    phone: '+971-568808896',
    email: 'contact@vtivalves.com',
    website: 'www.vtivalves.com',
    defaultCurrency: 'AED',
    defaultTaxLabel: 'VAT: 5% EXTRA (IF APPLICABLE)',
    certifications: ['IBR Approved', 'TUV Austria', 'NSIC Certified Co.', 'CE'],
  },
];

export const DEFAULT_SIGNATORIES: SignatoryProfile[] = [
  {
    id: 'sig-priyanka',
    name: 'Ms. Priyanka Sinalkar',
    designation: 'Marketing & Proposals',
    email: 'marketing@vtivalves.com',
    phone: '+91 9372201387',
  },
  {
    id: 'sig-sujata',
    name: 'Mrs. Sujata',
    designation: 'Asst. Mgr - Sales & Backup',
    email: 'backup@vtivalves.com',
    phone: '+91-9372201387',
  },
  {
    id: 'sig-shankey',
    name: 'Shankey Jalan',
    designation: 'Director - Marketing',
    email: 'shankey@vtivalves.com',
    phone: '+91-9115717371',
  },
];

export const DEFAULT_TERMS: CommercialTerms = {
  priceBasis: 'EX-WORKS',
  delivery: '14-16 WEEKS AFTER APPROVAL OF GA DRAWING',
  paymentTerms: '100% ADVANCED',
  taxes: 'GST: 18% EXTRA',
  guarantee: '12/18 MONTHS',
  freightCharges: 'AT YOUR ACCOUNT',
  quoteValidity: '30 DAYS',
};

export const DEFAULT_NOTES: string[] = [
  'This quotation is prepared based on the details provided at the enquiry stage.',
  'If there are any changes to the requirements not mentioned at the time of enquiry (technical / drawing), there will be price implications. The price will change according to the new requirements at any stage of the process and a revised quote will be sent to you.',
  'The delivery schedule will be confirmed upon receipt of the purchase order, GAD approval and advance payment. Any delays in payments or approvals may affect the delivery schedule.',
  'Testing: We will consider Hydro test for Seat & Body only. If you require any other testing, it shall be charged extra.',
  'TPI Inspection Charges are not in our scope.',
  'Certificates: Hydro Test Certificate, Material Test Certificate, Warranty Certificate & Compliance Reports only.',
  'After 6 days of receipt of Purchase Order, no cancellation will be allowed / acceptable.',
  'No part items / quantities can be acceptable unless & until we accept for the same in writing.',
];

export const DEFAULT_WORKSPACE_SETTINGS: WorkspaceSettings = {
  entities: DEFAULT_ENTITIES,
  signatories: DEFAULT_SIGNATORIES,
  defaultNotes: DEFAULT_NOTES,
  defaultTerms: DEFAULT_TERMS,
  defaultCurrency: 'INR',
  nextSequenceNumber: 2601761,
  llmConfig: {
    provider: 'gemini',
    model: 'gemini-helium',
  },
};

export const TYPO_REPLACEMENTS: Array<[RegExp, string, string]> = [
  [/\bDEIVICE\b/gi, 'DEVICE', 'DEIVICE -> DEVICE'],
  [/\bBRAIDAID\b/gi, 'BRAIDED', 'BRAIDAID -> BRAIDED'],
  [/\bMAAX TEMP\b/gi, 'MAX TEMP', 'MAAX TEMP -> MAX TEMP'],
  [/\b(\d+)\s*EG\s*C\b/gi, '$1 DEG C', 'EG C -> DEG C'],
  [/\bsucton\b/gi, 'suction', 'sucton -> suction'],
  [/\bSpeciifcation\b/gi, 'Specification', 'Speciifcation -> Specification'],
  [/\bvalvec\b/gi, 'valve', 'valvec -> valve'],
  [/\blgg\b/gi, 'lug', 'lgg -> lug'],
  [/\bOPERATED-Actuator\b/gi, 'OPERATED - Actuator', 'Spacing before Actuator'],
  [/\bSTELLIT\s*ED\b/gi, 'STELLITED', 'STELLIT ED -> STELLITED'],
  [/\bSTELLI\s*TED\b/gi, 'STELLITED', 'STELLI TED -> STELLITED'],
  [/\bPANTED RED\b/gi, 'PAINTED RED', 'PANTED RED -> PAINTED RED'],
  [/\b100%\s*ADVANCED\b/gi, '100% ADVANCE', '100% ADVANCED -> 100% ADVANCE'],
];

const TAG_TYPE_MAP: Record<string, string> = {
  '1': 'Gate',
  '2': 'Globe',
  '3': 'Check',
  '4': 'Ball',
  '5': 'Plug',
  '6': 'Butterfly',
};

const TAG_CLASS_MAP: Record<string, string> = {
  '0': '800# SW',
  '3': '150# RF',
  '4': '300# RF',
};

const TAG_SUFFIX_MAP: Record<string, string> = {
  '01': 'CS High-Temp / RT',
  '02': 'Steam / IBR Form III-C + Red Paint',
  '13': 'Caustic / Amine Service',
  '21': 'Std CS / 13Cr Trim',
  '45': 'CF8 / SS316',
  '66': 'CF3M / SS316L',
  '80': 'CI IS210 FG200 Waterworks',
  'TQ': 'Super Duplex A995 Gr.5A',
  'LM': 'Dual Plate CF8 + Inconel X-750',
  'FE': 'Hydrocarbon Dual Plate CS',
  'AE': 'Alloy / Special Trim CS',
  'AT': 'CPVC (Outside Metallic Scope)',
};

export function decodeVtiTag(tagNo: string): string | null {
  const clean = tagNo.trim().toUpperCase();
  if (!/^5[1-6][034][A-Z0-9]{2}$/.test(clean)) {
    return null;
  }
  const type = TAG_TYPE_MAP[clean[1]] || 'Valve';
  const cls = TAG_CLASS_MAP[clean[2]] || '';
  const suffix = TAG_SUFFIX_MAP[clean.slice(3)] || '';
  return [type, cls, suffix].filter(Boolean).join(' · ');
}
