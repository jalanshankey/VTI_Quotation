import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import {
  analyzeRfqPayload,
  draftDeviationsPayload,
  getProviderStatuses,
  type IncomingAttachment,
} from './api/_rfqCore.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

const app = express();
app.use(express.json({ limit: '25mb' }));

app.get('/api/health', (_req, res) => {
  const { defaultProvider, providers } = getProviderStatuses();
  res.json({
    ok: true,
    hasGeminiKey: Boolean(providers.find((p) => p.id === 'gemini')?.configured),
    defaultProvider,
    configuredProviders: providers.filter((p) => p.configured).map((p) => p.id),
  });
});

app.get('/api/llm/providers', (_req, res) => {
  res.json(getProviderStatuses());
});

app.post('/api/rfq/analyze', async (req, res) => {
  try {
    const body = req.body as {
      emailText?: string;
      attachments?: IncomingAttachment[];
      currencyHint?: string;
      provider?: string;
      model?: string;
    };
    const result = await analyzeRfqPayload(body);
    res.status(result.status).json(result.payload);
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : 'Unexpected server error while analyzing RFQ.';
    console.error('[api/rfq/analyze] error:', message);
    const status = message.includes('is not configured on the server')
      ? 503
      : message.includes('Unsupported LLM provider') || message.includes('Invalid model')
        ? 400
        : 500;
    res.status(status).json({ error: message });
  }
});

app.post('/api/rfq/draft-deviations', async (req, res) => {
  try {
    const body = req.body as {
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
