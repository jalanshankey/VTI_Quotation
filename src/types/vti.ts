export type ValveFamily =
  | 'BFV'
  | 'BALL'
  | 'CHECK'
  | 'GLOBE'
  | 'PLUG'
  | 'GATE'
  | 'SLUICE_GATE';

export type CurrencyCode = 'INR' | 'USD' | 'AED';

export type QuoteStatus = 'draft' | 'technical_submitted' | 'priced' | 'sent';

export interface ValveLineItem {
  id: string;
  srNo: number;
  tagNo: string;
  vtiCode?: string;
  vtiCodeStatus?: 'OK' | 'REVIEW REQUIRED' | 'NEW CODE REQUIRED';
  vtiCodeNotes?: string;
  materialCode?: string;
  valveMake: string;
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
  remarks?: string;
  unitPrice: number | null;
  isRegret?: boolean;
  regretReason?: string;
  location?: string;
  waterLevelMm?: number;
  platformLevelMm?: number;
  deliveryWeeks?: string;
}

export interface MissingDocItem {
  id: string;
  documentName: string;
  referencedIn: string;
  impact: string;
  resolved: boolean;
}

export interface DiscrepancyItem {
  id: string;
  issue: string;
  sourceA: string;
  sourceB: string;
  recommendation: string;
}

export interface ComplianceRiskItem {
  id: string;
  clause: string;
  requirement: string;
  vtiDefault: string;
  severity: 'high' | 'medium' | 'low';
  actionNeeded: string;
}

export interface DeviationRow {
  id: string;
  annexureGroup: string;
  documentClause: string;
  pageNo: string;
  originalText: string;
  proposedDeviation: string;
}

export interface ChecklistItem {
  id: string;
  item: string;
  requiresSignStamp: boolean;
  done: boolean;
}

export interface CommercialTerms {
  priceBasis: string;
  delivery: string;
  paymentTerms: string;
  taxes: string;
  guarantee: string;
  freightCharges: string;
  quoteValidity: string;
}

export interface CompanyEntity {
  id: string;
  label: string;
  companyName: string;
  tagline: string;
  regions: string;
  worksLabel: string;
  address: string;
  phone: string;
  email: string;
  website: string;
  defaultCurrency: CurrencyCode;
  defaultTaxLabel: string;
  certifications: string[];
}

export interface SignatoryProfile {
  id: string;
  name: string;
  designation: string;
  email: string;
  phone: string;
}

export interface RevisionLogEntry {
  revisionNo: number;
  date: string;
  quoteRef: string;
  note: string;
  totalValue: number;
}

export interface QuotationRecord {
  id: string;
  baseRef: string;
  revisionNo: number;
  previousOfferRef?: string;
  revisionReason?: string;
  quoteDate: string;
  status: QuoteStatus;
  currency: CurrencyCode;
  workflowType: 'standard_valves' | 'special_sluice_gates' | 'mixed';
  isSampleTemplate?: boolean;
  sampleLabel?: string;
  executiveSummary: string;
  customerCompany: string;
  customerAddress: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  enquiryRef: string;
  enquiryDate: string;
  projectName: string;
  entityId: string;
  signatoryId: string;
  preparedBy: string;
  docRevNo: string;
  terms: CommercialTerms;
  notes: string[];
  items: ValveLineItem[];
  missingDocuments: MissingDocItem[];
  documentDiscrepancies: DiscrepancyItem[];
  complianceRisks: ComplianceRiskItem[];
  deviations: DeviationRow[];
  submissionChecklist: ChecklistItem[];
  revisionHistory: RevisionLogEntry[];
  sourceEmailText?: string;
  updatedAt: string;
}

export interface PriceBankEntry {
  id: string;
  specKey: string;
  family: ValveFamily;
  size: string;
  ratingClass: string;
  bodyCover: string;
  operation: string;
  tagNo: string;
  valveType: string;
  unitPrice: number;
  currency: CurrencyCode;
  sourceRef: string;
  customerCompany: string;
  quotedDate: string;
}

export type LlmProviderId = 'local' | 'gemini' | 'openai' | 'anthropic' | 'custom';

export interface LlmProviderStatus {
  id: LlmProviderId;
  label: string;
  vendor: string;
  configured: boolean;
  defaultModel: string;
  models: string[];
  requiredEnvVars: string[];
  supportsPdfDirect: boolean;
  supportsImages: boolean;
}

export interface LlmPreference {
  provider: LlmProviderId;
  model: string;
}

export interface WorkspaceSettings {
  entities: CompanyEntity[];
  signatories: SignatoryProfile[];
  defaultNotes: string[];
  defaultTerms: CommercialTerms;
  defaultCurrency: CurrencyCode;
  nextSequenceNumber: number;
  llmConfig?: LlmPreference;
}

export interface FamilyMeta {
  code: ValveFamily;
  suffix: string;
  label: string;
  shortLabel: string;
  bodyLabel: string;
  trimPrimaryLabel: string;
  trimSeatLabel: string;
  trimSecondaryLabel: string | null;
}

export interface PriceAnomaly {
  specKey: string;
  summary: string;
  itemIds: string[];
  prices: number[];
  minPrice: number;
  maxPrice: number;
}
