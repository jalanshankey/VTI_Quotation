import { draftDeviationsPayload } from '../_rfqCore.ts';

interface VercelReq {
  method?: string;
  body?: unknown;
}

interface VercelRes {
  status: (code: number) => VercelRes;
  json: (body: unknown) => void;
  setHeader: (name: string, value: string) => void;
}

export default async function handler(req: VercelReq, res: VercelRes) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    res.status(405).json({ error: 'Method not allowed. Use POST.' });
    return;
  }

  try {
    const rawBody = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const body = rawBody as {
      projectName?: string;
      customerCompany?: string;
      tenderNotes?: string;
      currentTerms?: Record<string, string>;
      provider?: string;
      model?: string;
    };
    const result = await draftDeviationsPayload(body);
    res.status(result.status).json(result.payload);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unable to draft deviations.';
    console.error('[api/rfq/draft-deviations] error:', message);
    const status = message.includes('is not configured on the server')
      ? 503
      : message.includes('Unsupported LLM provider') || message.includes('Invalid model')
        ? 400
        : 500;
    res.status(status).json({ error: message });
  }
}
