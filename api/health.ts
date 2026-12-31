import { getProviderStatuses } from './_rfqCore.ts';

interface VercelReq {
  method?: string;
}

interface VercelRes {
  status: (code: number) => VercelRes;
  json: (body: unknown) => void;
}

export default function handler(_req: VercelReq, res: VercelRes) {
  const { defaultProvider, providers } = getProviderStatuses();
  res.status(200).json({
    ok: true,
    hasGeminiKey: Boolean(providers.find((p) => p.id === 'gemini')?.configured),
    defaultProvider,
    configuredProviders: providers.filter((p) => p.configured).map((p) => p.id),
  });
}
