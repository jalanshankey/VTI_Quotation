import { GoogleGenAI } from '@google/genai';

export type LlmProviderId = 'gemini' | 'openai' | 'anthropic' | 'custom';

export interface IncomingAttachment {
  name: string;
  mimeType: string;
  dataBase64?: string;
  extractedText?: string;
}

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

const SAFE_MODEL_RE = /^[a-zA-Z0-9._:/-]{1,100}$/;

const PROVIDER_DEFINITIONS: Record<
  LlmProviderId,
  Omit<LlmProviderStatus, 'configured' | 'defaultModel'>
> = {
  gemini: {
    id: 'gemini',
    label: 'Google Gemini',
    vendor: 'Google',
    models: ['gemini-helium', 'gemini-4-hydrogen', 'gemini-3.5-flash-lite'],
    requiredEnvVars: ['GEMINI_API_KEY'],
    supportsPdfDirect: true,
    supportsImages: true,
  },
  openai: {
    id: 'openai',
    label: 'ChatGPT (OpenAI)',
    vendor: 'OpenAI',
    models: ['gpt-4.1', 'gpt-4.1-mini', 'gpt-4o', 'gpt-4o-mini'],
    requiredEnvVars: ['OPENAI_API_KEY'],
    supportsPdfDirect: true,
    supportsImages: true,
  },
  anthropic: {
    id: 'anthropic',
    label: 'Claude (Anthropic)',
    vendor: 'Anthropic',
    models: [
      'claude-sonnet-4-20250514',
      'claude-opus-4-20250514',
      'claude-3-7-sonnet-20250219',
      'claude-3-5-haiku-20241022',
    ],
    requiredEnvVars: ['ANTHROPIC_API_KEY'],
    supportsPdfDirect: true,
    supportsImages: true,
  },
  custom: {
    id: 'custom',
    label: 'Custom OpenAI-Compatible',
    vendor: 'External Gateway',
    models: [],
    requiredEnvVars: ['CUSTOM_LLM_BASE_URL', 'CUSTOM_LLM_API_KEY', 'CUSTOM_LLM_MODEL'],
    supportsPdfDirect: false,
    supportsImages: true,
  },
};

function cleanEnv(name: string): string {
  const val = process.env[name];
  if (!val) return '';
  const trimmed = val.trim();
  if (trimmed === 'MY_GEMINI_API_KEY' || trimmed === 'MY_APP_URL') return '';
  return trimmed;
}

export function isValidProviderId(value: unknown): value is LlmProviderId {
  return value === 'gemini' || value === 'openai' || value === 'anthropic' || value === 'custom';
}

function getDefaultModelForProvider(provider: LlmProviderId): string {
  switch (provider) {
    case 'gemini':
      return cleanEnv('GEMINI_MODEL') || 'gemini-helium';
    case 'openai':
      return cleanEnv('OPENAI_MODEL') || 'gpt-4.1';
    case 'anthropic':
      return cleanEnv('ANTHROPIC_MODEL') || 'claude-sonnet-4-20250514';
    case 'custom':
      return cleanEnv('CUSTOM_LLM_MODEL') || 'gpt-4o-mini';
  }
}

export function isProviderConfigured(provider: LlmProviderId): boolean {
  switch (provider) {
    case 'gemini':
      return Boolean(cleanEnv('GEMINI_API_KEY'));
    case 'openai':
      return Boolean(cleanEnv('OPENAI_API_KEY'));
    case 'anthropic':
      return Boolean(cleanEnv('ANTHROPIC_API_KEY'));
    case 'custom':
      return Boolean(
        cleanEnv('CUSTOM_LLM_BASE_URL') &&
          cleanEnv('CUSTOM_LLM_API_KEY') &&
          cleanEnv('CUSTOM_LLM_MODEL')
      );
  }
}

export function getProviderStatuses(): {
  defaultProvider: LlmProviderId;
  providers: LlmProviderStatus[];
} {
  const providers = (['gemini', 'openai', 'anthropic', 'custom'] as LlmProviderId[]).map((id) => {
    const def = PROVIDER_DEFINITIONS[id];
    const defaultModel = getDefaultModelForProvider(id);
    const models =
      def.models.length > 0
        ? def.models.includes(defaultModel)
          ? def.models
          : [defaultModel, ...def.models]
        : [defaultModel];
    return {
      ...def,
      configured: isProviderConfigured(id),
      defaultModel,
      models,
    };
  });

  const envDefault = cleanEnv('DEFAULT_LLM_PROVIDER');
  const preferredDefault: LlmProviderId = isValidProviderId(envDefault)
    ? envDefault
    : providers.find((p) => p.configured)?.id || 'gemini';

  return { defaultProvider: preferredDefault, providers };
}

function resolveProviderAndModel(requestedProvider?: unknown, requestedModel?: unknown): {
  provider: LlmProviderId;
  model: string;
} {
  let provider: LlmProviderId;
  if (requestedProvider !== undefined && requestedProvider !== null && requestedProvider !== '') {
    if (!isValidProviderId(requestedProvider)) {
      throw new Error(
        `Unsupported LLM provider "${String(requestedProvider)}". Allowed values: gemini, openai, anthropic, custom.`
      );
    }
    provider = requestedProvider;
  } else {
    provider = getProviderStatuses().defaultProvider;
  }

  let model = getDefaultModelForProvider(provider);
  if (typeof requestedModel === 'string' && requestedModel.trim()) {
    const candidate = requestedModel.trim();
    if (!SAFE_MODEL_RE.test(candidate)) {
      throw new Error('Invalid model identifier format.');
    }
    model = candidate;
  }

  if (!isProviderConfigured(provider)) {
    const needed = PROVIDER_DEFINITIONS[provider].requiredEnvVars.join(', ');
    throw new Error(
      `${PROVIDER_DEFINITIONS[provider].label} is not configured on the server. Set ${needed} in your server or Vercel Environment Variables and redeploy.`
    );
  }

  return { provider, model };
}

function validateExternalBaseUrl(rawUrl: string): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('CUSTOM_LLM_BASE_URL must be a valid http(s) URL.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('CUSTOM_LLM_BASE_URL must use http:// or https://.');
  }
  const host = parsed.hostname.toLowerCase();
  if (host === '169.254.169.254' || host === 'metadata.google.internal') {
    throw new Error('CUSTOM_LLM_BASE_URL host is not permitted.');
  }
  return rawUrl.replace(/\/+$/, '');
}

export function getGeminiClient(): GoogleGenAI {
  const apiKey = cleanEnv('GEMINI_API_KEY');
  if (!apiKey) {
    throw new Error(
      'Google Gemini is not configured on the server. Set GEMINI_API_KEY in your server or Vercel Environment Variables and redeploy.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export const ANALYSIS_SCHEMA = {
  type: 'object',
  properties: {
    customerCompany: { type: 'string' },
    customerAddress: { type: 'string' },
    contactName: { type: 'string' },
    contactEmail: { type: 'string' },
    contactPhone: { type: 'string' },
    enquiryRef: { type: 'string' },
    enquiryDate: { type: 'string' },
    projectName: { type: 'string' },
    suggestedQuoteRef: { type: 'string' },
    workflowType: {
      type: 'string',
      enum: ['standard_valves', 'special_sluice_gates', 'mixed'],
    },
    isRevision: { type: 'boolean' },
    previousOfferRef: { type: 'string' },
    revisionNo: { type: 'number' },
    revisionReason: { type: 'string' },
    executiveSummary: { type: 'string' },
    suggestedCurrency: {
      type: 'string',
      enum: ['INR', 'USD', 'AED'],
    },
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          tagNo: { type: 'string' },
          materialCode: { type: 'string' },
          family: {
            type: 'string',
            enum: ['BFV', 'BALL', 'CHECK', 'GLOBE', 'PLUG', 'GATE', 'SLUICE_GATE'],
          },
          valveType: { type: 'string' },
          qty: { type: 'number' },
          application: { type: 'string' },
          designStd: { type: 'string' },
          testingStd: { type: 'string' },
          size: { type: 'string' },
          ratingClass: { type: 'string' },
          endConnection: { type: 'string' },
          bodyCover: { type: 'string' },
          sidePiece: { type: 'string' },
          trimPrimary: { type: 'string' },
          trimSeat: { type: 'string' },
          trimSecondary: { type: 'string' },
          operation: { type: 'string' },
          additionalRequirement: { type: 'string' },
          remarks: { type: 'string' },
          isRegret: { type: 'boolean' },
          regretReason: { type: 'string' },
          location: { type: 'string' },
          waterLevelMm: { type: 'number' },
          platformLevelMm: { type: 'number' },
        },
        required: ['family', 'valveType', 'qty', 'size'],
      },
    },
    missingDocuments: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          documentName: { type: 'string' },
          referencedIn: { type: 'string' },
          impact: { type: 'string' },
        },
        required: ['documentName', 'impact'],
      },
    },
    documentDiscrepancies: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          issue: { type: 'string' },
          sourceA: { type: 'string' },
          sourceB: { type: 'string' },
          recommendation: { type: 'string' },
        },
        required: ['issue', 'recommendation'],
      },
    },
    complianceRisks: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          clause: { type: 'string' },
          requirement: { type: 'string' },
          vtiDefault: { type: 'string' },
          severity: { type: 'string', enum: ['high', 'medium', 'low'] },
          actionNeeded: { type: 'string' },
        },
        required: ['clause', 'requirement', 'severity', 'actionNeeded'],
      },
    },
    deviations: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          annexureGroup: { type: 'string' },
          documentClause: { type: 'string' },
          pageNo: { type: 'string' },
          originalText: { type: 'string' },
          proposedDeviation: { type: 'string' },
        },
        required: ['annexureGroup', 'documentClause', 'originalText', 'proposedDeviation'],
      },
    },
    submissionChecklist: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          item: { type: 'string' },
          requiresSignStamp: { type: 'boolean' },
        },
        required: ['item', 'requiresSignStamp'],
      },
    },
  },
  required: [
    'customerCompany',
    'enquiryRef',
    'workflowType',
    'isRevision',
    'executiveSummary',
    'items',
    'missingDocuments',
    'documentDiscrepancies',
    'complianceRisks',
    'deviations',
    'submissionChecklist',
  ],
};

export const DEVIATIONS_SCHEMA = {
  type: 'array',
  items: {
    type: 'object',
    properties: {
      annexureGroup: { type: 'string' },
      documentClause: { type: 'string' },
      pageNo: { type: 'string' },
      originalText: { type: 'string' },
      proposedDeviation: { type: 'string' },
    },
    required: ['annexureGroup', 'documentClause', 'originalText', 'proposedDeviation'],
  },
};

export const SYSTEM_INSTRUCTION = `You are an expert industrial valve & sluice-gate proposal engineer for Valve-Tech Industries (VTI), India & UAE.
Your task is to analyze customer RFQ emails and attached documents (BOQs, PDFs, images, spreadsheets) and extract a structured technical-commercial quotation package.

VTI Default Terms (compare tender clauses against these to surface conflicts & deviations):
- Price Basis: EX-WORKS (Taloja, Navi Mumbai)
- Delivery: 14-16 WEEKS AFTER APPROVAL OF GA DRAWING
- Payment: 100% ADVANCED
- Taxes: GST 18% EXTRA
- Guarantee/Warranty: 12/18 MONTHS (12 mo commissioning / 18 mo dispatch)
- Freight: AT BUYER'S ACCOUNT
- Validity: 30 DAYS
- Testing included: Hydro test for Seat & Body only (extra NDT/RT/TPI chargeable)
- TPI Charges: Excluded from VTI scope
- Certificates: Hydro Test, MTC, Warranty & Compliance Reports only
- Cancellation: Not allowed after 6 days of PO
- Scope note: CPVC / plastic valves are typically outside VTI metallic scope -> flag isRegret=true with regretReason="CPVC outside VTI standard metallic valve scope".

Valve family mapping rules (used for auto-splitting into -A..-G):
- BFV: Butterfly valves (wafer/lug/flanged, double/triple offset)
- BALL: Ball valves (1/2/3-piece, floating/trunnion, API 6D / ISO 17292)
- CHECK: Check / NRV / Swing / Dual Plate / Lift Check valves
- GLOBE: Globe valves (OS&Y, bolted bonnet, bellows seal)
- PLUG: Plug valves (sleeved, PTFE, lubricated, API 599)
- GATE: Gate / circular sluice valves (API 600, API 602, IS 14846)
- SLUICE_GATE: Rectangular/channel waterworks sluice gates (W x H mm, head/water level, platform height)

Rules for extraction:
1. Extract EVERY single BOQ line item faithfully with exact customer tag numbers (tagNo), customer material/SAP/item codes (materialCode), quantities, sizes, ratings, materials (including sidePiece/bonnet when given), end connections, design/testing standards, and special notes (e.g., IBR Form III-C, Fire-safe API 607/6FA, RT%, actuators, companion flanges/fasteners/gaskets, locking devices).
2. Clean obvious spelling typos in descriptions (e.g., DEIVICE -> DEVICE, BRAIDAID -> BRAIDED, MAAX TEMP -> MAX TEMP, sucton -> SUCTION, Speciifcation -> SPECIFICATION, valvec -> VALVE, lgg -> LUG) while keeping engineering codes intact.
3. For trim fields:
   - GATE: trimPrimary=WEDGE, trimSeat=SEAT, trimSecondary=SHAFT/STEM
   - GLOBE: trimPrimary=PLUG, trimSeat=SEAT, trimSecondary=SHAFT/STEM
   - BALL: trimPrimary=BALL, trimSeat=SEAT, trimSecondary=SHAFT/STEM
   - BFV: trimPrimary=DISC, trimSeat=SEAT, trimSecondary=SHAFT/STEM
   - CHECK: trimPrimary=DISC, trimSeat=SEAT, trimSecondary=HINGE/PIN
   - PLUG: trimPrimary=PLUG, trimSeat=SEAT, trimSecondary=""
   - SLUICE_GATE: put W x H mm in size, location, waterLevelMm, platformLevelMm
4. If the email thread references an earlier VTI offer (e.g. VTIQB...), mark isRevision=true, populate previousOfferRef, revisionNo (increment from prior), and revisionReason.
5. Thoroughly check for missing referenced attachments (BOQs, painting specs, E&I/motor specs, approved vendor lists, special datasheets), internal document number/location mismatches, and commercial/technical conflicts (F.O.T. vs Ex-Works, 2-yr O&M spares, commissioning spares, first fill + extra oil, 14-day P&G test with LD, Plant 3D/AutoCAD deliverables, painting exemptions, IE4 motors, IP65, 10% surplus fasteners, sign & stamp rules).
6. Draft clear, concise, professional Deviation Table rows categorized appropriately (e.g., "Technical Deviation (Annex-I)", "General Conditions (Annex-II)", "Exclusions (Annex-IX)", or "Annexure-1 Deviation").
7. Never invent prices or commercial rates—leave pricing out (VTI enters commercial rates manually).
8. Output valid JSON matching the requested schema strictly.`;

export function extractJsonText(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced && fenced[1]) {
    return fenced[1].trim();
  }
  const firstObj = trimmed.indexOf('{');
  const firstArr = trimmed.indexOf('[');
  if (firstObj === -1 && firstArr === -1) return trimmed;
  if (firstArr !== -1 && (firstObj === -1 || firstArr < firstObj)) {
    const lastArr = trimmed.lastIndexOf(']');
    if (lastArr > firstArr) return trimmed.slice(firstArr, lastArr + 1).trim();
  }
  if (firstObj !== -1) {
    const lastObj = trimmed.lastIndexOf('}');
    if (lastObj > firstObj) return trimmed.slice(firstObj, lastObj + 1).trim();
  }
  return trimmed;
}

async function runGeminiCall(params: {
  model: string;
  systemInstruction: string;
  prompt: string;
  attachments: IncomingAttachment[];
  schema: Record<string, unknown>;
}): Promise<string> {
  const ai = getGeminiClient();
  const contentBlocks: Array<Record<string, unknown>> = [];

  for (const att of params.attachments) {
    if (att.extractedText && att.extractedText.trim()) continue;
    if (!att.dataBase64 || !att.mimeType) continue;
    const mime = att.mimeType.toLowerCase();
    if (mime.startsWith('image/')) {
      contentBlocks.push({
        type: 'image',
        mime_type: mime,
        data: att.dataBase64,
      });
    } else if (mime === 'application/pdf') {
      contentBlocks.push({
        type: 'document',
        mime_type: 'application/pdf',
        data: att.dataBase64,
      });
    }
  }

  contentBlocks.push({
    type: 'text',
    text: params.prompt,
  });

  const interaction = await ai.interactions.create({
    model: params.model,
    system_instruction: params.systemInstruction,
    input: contentBlocks as never,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: params.schema,
    } as never,
  });

  return interaction.output_text || '';
}

async function runOpenAiCompatibleCall(params: {
  provider: 'openai' | 'custom';
  model: string;
  systemInstruction: string;
  prompt: string;
  attachments: IncomingAttachment[];
  schema: Record<string, unknown>;
}): Promise<string> {
  const isCustom = params.provider === 'custom';
  const apiKey = isCustom ? cleanEnv('CUSTOM_LLM_API_KEY') : cleanEnv('OPENAI_API_KEY');
  const baseUrl = isCustom
    ? validateExternalBaseUrl(cleanEnv('CUSTOM_LLM_BASE_URL'))
    : 'https://api.openai.com/v1';

  const userContent: Array<Record<string, unknown>> = [
    {
      type: 'text',
      text: `${params.prompt}\n\nRespond ONLY with valid JSON conforming strictly to this JSON Schema:\n${JSON.stringify(params.schema)}`,
    },
  ];

  const skippedPdfNames: string[] = [];
  for (const att of params.attachments) {
    if (att.extractedText && att.extractedText.trim()) continue;
    if (!att.dataBase64 || !att.mimeType) continue;
    const mime = att.mimeType.toLowerCase();
    if (mime.startsWith('image/')) {
      userContent.push({
        type: 'image_url',
        image_url: { url: `data:${mime};base64,${att.dataBase64}` },
      });
    } else if (mime === 'application/pdf') {
      if (!isCustom) {
        userContent.push({
          type: 'file',
          file: {
            filename: att.name,
            file_data: `data:application/pdf;base64,${att.dataBase64}`,
          },
        });
      } else {
        skippedPdfNames.push(att.name);
      }
    }
  }

  if (skippedPdfNames.length > 0) {
    userContent.push({
      type: 'text',
      text: `Note: Direct binary PDF attachments (${skippedPdfNames.join(', ')}) are not supported by the custom endpoint. Rely on provided email text and extracted spreadsheet text.`,
    });
  }

  const endpoint = `${baseUrl}/chat/completions`;
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: params.model,
      messages: [
        { role: 'system', content: params.systemInstruction },
        { role: 'user', content: userContent },
      ],
      ...(params.schema.type === 'object' ? { response_format: { type: 'json_object' } } : {}),
    }),
  });

  const rawBody = await response.text();
  if (!response.ok) {
    let detail = rawBody.slice(0, 300);
    try {
      const parsed = JSON.parse(rawBody) as { error?: { message?: string } | string };
      if (typeof parsed.error === 'string') detail = parsed.error;
      else if (parsed.error?.message) detail = parsed.error.message;
    } catch {
      // Keep trimmed text
    }
    throw new Error(
      `${PROVIDER_DEFINITIONS[params.provider].label} returned HTTP ${response.status}: ${detail}`
    );
  }

  const json = JSON.parse(rawBody) as {
    choices?: Array<{ message?: { content?: string | Array<{ text?: string }> } }>;
  };
  const content = json.choices?.[0]?.message?.content;
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content.map((part) => part.text || '').join('\n');
  }
  return '';
}

async function runAnthropicCall(params: {
  model: string;
  systemInstruction: string;
  prompt: string;
  attachments: IncomingAttachment[];
  schema: Record<string, unknown>;
}): Promise<string> {
  const apiKey = cleanEnv('ANTHROPIC_API_KEY');
  const contentBlocks: Array<Record<string, unknown>> = [];

  for (const att of params.attachments) {
    if (att.extractedText && att.extractedText.trim()) continue;
    if (!att.dataBase64 || !att.mimeType) continue;
    const mime = att.mimeType.toLowerCase();
    if (mime.startsWith('image/')) {
      contentBlocks.push({
        type: 'image',
        source: {
          type: 'base64',
          media_type: mime,
          data: att.dataBase64,
        },
      });
    } else if (mime === 'application/pdf') {
      contentBlocks.push({
        type: 'document',
        source: {
          type: 'base64',
          media_type: 'application/pdf',
          data: att.dataBase64,
        },
      });
    }
  }

  contentBlocks.push({
    type: 'text',
    text: `${params.prompt}\n\nRespond ONLY with valid JSON conforming strictly to this JSON Schema (no markdown fences or commentary):\n${JSON.stringify(params.schema)}`,
  });

  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: params.model,
      max_tokens: 8192,
      system: params.systemInstruction,
      messages: [{ role: 'user', content: contentBlocks }],
    }),
  });

  const rawBody = await response.text();
  if (!response.ok) {
    let detail = rawBody.slice(0, 300);
    try {
      const parsed = JSON.parse(rawBody) as { error?: { message?: string } };
      if (parsed.error?.message) detail = parsed.error.message;
    } catch {
      // Keep trimmed text
    }
    throw new Error(`Claude (Anthropic) returned HTTP ${response.status}: ${detail}`);
  }

  const json = JSON.parse(rawBody) as {
    content?: Array<{ type?: string; text?: string }>;
  };
  const texts = (json.content || [])
    .filter((block) => block.type === 'text' && typeof block.text === 'string')
    .map((block) => block.text || '');
  return texts.join('\n');
}

async function runStructuredLlm(params: {
  provider: LlmProviderId;
  model: string;
  systemInstruction: string;
  prompt: string;
  attachments: IncomingAttachment[];
  schema: Record<string, unknown>;
}): Promise<string> {
  if (params.provider === 'gemini') {
    return runGeminiCall(params);
  }
  if (params.provider === 'anthropic') {
    return runAnthropicCall(params);
  }
  return runOpenAiCompatibleCall({ ...params, provider: params.provider });
}

export async function analyzeRfqPayload(body: {
  emailText?: string;
  attachments?: IncomingAttachment[];
  currencyHint?: string;
  provider?: string;
  model?: string;
}) {
  const safeAttachments = Array.isArray(body?.attachments) ? body.attachments : [];
  const safeEmailText = typeof body?.emailText === 'string' ? body.emailText.trim() : '';

  if (!safeEmailText && safeAttachments.length === 0) {
    return {
      status: 400,
      payload: { error: 'Please paste an RFQ email or attach at least one document.' },
    };
  }

  const { provider, model } = resolveProviderAndModel(body?.provider, body?.model);

  let combinedPrompt =
    'Analyze this customer RFQ package for Valve-Tech Industries and produce the complete structured quotation extraction JSON.\n';
  if (body?.currencyHint) {
    combinedPrompt += `Preferred currency context: ${body.currencyHint}.\n`;
  }
  if (safeEmailText) {
    combinedPrompt += `\n--- CUSTOMER EMAIL / THREAD ---\n${safeEmailText}\n`;
  }

  const attachedNames: string[] = [];
  for (const att of safeAttachments) {
    attachedNames.push(att.name);
    if (att.extractedText && att.extractedText.trim()) {
      combinedPrompt += `\n--- ATTACHMENT TEXT: ${att.name} ---\n${att.extractedText.slice(0, 120000)}\n`;
    }
  }
  if (attachedNames.length > 0) {
    combinedPrompt += `\nAttached filenames received: ${attachedNames.join(', ')}\n`;
  }

  const outputText = await runStructuredLlm({
    provider,
    model,
    systemInstruction: SYSTEM_INSTRUCTION,
    prompt: combinedPrompt,
    attachments: safeAttachments,
    schema: ANALYSIS_SCHEMA,
  });

  if (!outputText) {
    return {
      status: 502,
      payload: { error: 'The analysis service returned an empty response. Please try again.' },
    };
  }

  return {
    status: 200,
    payload: {
      analysis: JSON.parse(extractJsonText(outputText)),
      usedProvider: provider,
      usedModel: model,
    },
  };
}

export async function draftDeviationsPayload(body: {
  projectName?: string;
  customerCompany?: string;
  tenderNotes?: string;
  currentTerms?: Record<string, string>;
  provider?: string;
  model?: string;
}) {
  const { provider, model } = resolveProviderAndModel(body?.provider, body?.model);

  const prompt = `Draft formal, polite, commercially protective engineering deviation rows for Valve-Tech Industries (VTI).
Customer: ${body?.customerCompany || 'Client'}
Project: ${body?.projectName || 'Project'}
VTI Commercial Terms: ${JSON.stringify(body?.currentTerms || {})}
Tender Notes / Clauses to review:
${body?.tenderNotes || 'Standard EPC tender requirements'}

Return a JSON array of deviation objects with fields: annexureGroup, documentClause, pageNo, originalText, proposedDeviation.`;

  const outputText = await runStructuredLlm({
    provider,
    model,
    systemInstruction:
      'You are a senior proposal engineer drafting clear deviation clauses for industrial valve offers. Keep prose concise and protective of VTI scope.',
    prompt,
    attachments: [],
    schema: DEVIATIONS_SCHEMA,
  });

  const parsed = outputText ? JSON.parse(extractJsonText(outputText)) : [];
  const deviations = Array.isArray(parsed)
    ? parsed
    : Array.isArray((parsed as { deviations?: unknown[] })?.deviations)
      ? (parsed as { deviations: unknown[] }).deviations
      : [];

  return {
    status: 200,
    payload: { deviations, usedProvider: provider, usedModel: model },
  };
}
