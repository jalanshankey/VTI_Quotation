import { analyzeRfqPayload, type IncomingAttachment } from '../_rfqCore.ts';

interface VercelReq {
  method?: string;
  body?: unknown;
}

interface VercelRes {
  status: (code: number) => VercelRes;
  json: (body: unknown) => void;
  setHeader: (name: string, value: string) => void;
}

export const config = {
  api: {
    bodyParser: {
      sizeLimit: '25mb',
    },
  },
};

export default async function handler(req: VercelReq, res: VercelRes) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    res.status(405).json({ error: 'Method not allowed. Use POST.' });
    return;
  }

  try {
    const rawBody = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const body = rawBody as {
      emailText?: string;
      attachments?: IncomingAttachment[];
      currencyHint?: string;
    };
    const result = await analyzeRfqPayload(body);
    res.status(result.status).json(result.payload);
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : 'Unexpected server error while analyzing RFQ.';
    console.error('[api/rfq/analyze] error:', message);
    const status = message.includes('GEMINI_API_KEY') ? 503 : 500;
    res.status(status).json({ error: message });
  }
}
