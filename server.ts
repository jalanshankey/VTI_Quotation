import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in the server environment.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

interface IncomingAttachment {
  name: string;
  mimeType: string;
  dataBase64?: string;
  extractedText?: string;
}

const ANALYSIS_SCHEMA = {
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

const SYSTEM_INSTRUCTION = `You are an expert industrial valve & sluice-gate proposal engineer for Valve-Tech Industries (VTI), India & UAE.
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
1. Extract EVERY single BOQ line item faithfully with exact quantities, sizes, ratings, materials, end connections, design/testing standards, and special notes (e.g., IBR Form III-C, Fire-safe API 607/6FA, RT%, actuators, companion flanges/fasteners/gaskets, locking devices).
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

function extractJsonText(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('```')) {
    return trimmed.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }
  return trimmed;
}

const app = express();
app.use(express.json({ limit: '25mb' }));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, hasGeminiKey: Boolean(process.env.GEMINI_API_KEY) });
});

app.post('/api/rfq/analyze', async (req, res) => {
  try {
    const { emailText, attachments, currencyHint } = req.body as {
      emailText?: string;
      attachments?: IncomingAttachment[];
      currencyHint?: string;
    };

    const safeAttachments = Array.isArray(attachments) ? attachments : [];
    const safeEmailText = typeof emailText === 'string' ? emailText.trim() : '';

    if (!safeEmailText && safeAttachments.length === 0) {
      res.status(400).json({ error: 'Please paste an RFQ email or attach at least one document.' });
      return;
    }

    const ai = getGeminiClient();

    const contentBlocks: Array<Record<string, unknown>> = [];

    let combinedPrompt = 'Analyze this customer RFQ package for Valve-Tech Industries and produce the complete structured quotation extraction JSON.\n';
    if (currencyHint) {
      combinedPrompt += `Preferred currency context: ${currencyHint}.\n`;
    }
    if (safeEmailText) {
      combinedPrompt += `\n--- CUSTOMER EMAIL / THREAD ---\n${safeEmailText}\n`;
    }

    const attachedNames: string[] = [];
    for (const att of safeAttachments) {
      attachedNames.push(att.name);
      if (att.extractedText && att.extractedText.trim()) {
        combinedPrompt += `\n--- ATTACHMENT TEXT: ${att.name} ---\n${att.extractedText.slice(0, 120000)}\n`;
      } else if (att.dataBase64 && att.mimeType) {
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
    }

    if (attachedNames.length > 0) {
      combinedPrompt += `\nAttached filenames received: ${attachedNames.join(', ')}\n`;
    }

    contentBlocks.push({
      type: 'text',
      text: combinedPrompt,
    });

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: SYSTEM_INSTRUCTION,
      input: contentBlocks as never,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: ANALYSIS_SCHEMA,
      } as never,
    });

    const outputText = interaction.output_text;
    if (!outputText) {
      res.status(502).json({ error: 'The analysis service returned an empty response. Please try again.' });
      return;
    }

    const parsed = JSON.parse(extractJsonText(outputText));
    res.json({ analysis: parsed });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unexpected server error while analyzing RFQ.';
    console.error('[api/rfq/analyze] error:', message);
    const status = message.includes('GEMINI_API_KEY') ? 503 : 500;
    res.status(status).json({ error: message });
  }
});

app.post('/api/rfq/draft-deviations', async (req, res) => {
  try {
    const { projectName, customerCompany, tenderNotes, currentTerms } = req.body as {
      projectName?: string;
      customerCompany?: string;
      tenderNotes?: string;
      currentTerms?: Record<string, string>;
    };

    const ai = getGeminiClient();

    const prompt = `Draft formal, polite, commercially protective engineering deviation rows for Valve-Tech Industries (VTI).
Customer: ${customerCompany || 'Client'}
Project: ${projectName || 'Project'}
VTI Commercial Terms: ${JSON.stringify(currentTerms || {})}
Tender Notes / Clauses to review:
${tenderNotes || 'Standard EPC tender requirements'}

Return a JSON array of deviation objects with fields: annexureGroup, documentClause, pageNo, originalText, proposedDeviation.`;

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: 'You are a senior proposal engineer drafting clear deviation clauses for industrial valve offers. Keep prose concise and protective of VTI scope.',
      input: prompt,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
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
      } as never,
    });

    const outputText = interaction.output_text;
    const deviations = outputText ? JSON.parse(extractJsonText(outputText)) : [];
    res.json({ deviations });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unable to draft deviations.';
    console.error('[api/rfq/draft-deviations] error:', message);
    res.status(500).json({ error: message });
  }
});

async function startServer() {
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`VTI Quotation Studio server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
