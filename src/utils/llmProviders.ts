import { LlmProviderId, LlmProviderStatus } from '../types/vti';

export interface ProvidersApiResponse {
  defaultProvider: LlmProviderId;
  providers: LlmProviderStatus[];
}

export const LOCAL_PROVIDER_STATUS: LlmProviderStatus = {
  id: 'local',
  label: 'Built-in Parser (No AI / Free)',
  vendor: 'On-Device Rules',
  configured: true,
  defaultModel: 'vti-rules-v1',
  models: ['vti-rules-v1'],
  requiredEnvVars: [],
  supportsPdfDirect: false,
  supportsImages: false,
};

export const FALLBACK_PROVIDERS: LlmProviderStatus[] = [
  LOCAL_PROVIDER_STATUS,
  {
    id: 'gemini',
    label: 'Google Gemini',
    vendor: 'Google',
    configured: false,
    defaultModel: 'gemini-helium',
    models: ['gemini-helium', 'gemini-4-hydrogen', 'gemini-3.5-flash-lite'],
    requiredEnvVars: ['GEMINI_API_KEY'],
    supportsPdfDirect: true,
    supportsImages: true,
  },
  {
    id: 'openai',
    label: 'ChatGPT (OpenAI)',
    vendor: 'OpenAI',
    configured: false,
    defaultModel: 'gpt-4.1',
    models: ['gpt-4.1', 'gpt-4.1-mini', 'gpt-4o', 'gpt-4o-mini'],
    requiredEnvVars: ['OPENAI_API_KEY'],
    supportsPdfDirect: true,
    supportsImages: true,
  },
  {
    id: 'anthropic',
    label: 'Claude (Anthropic)',
    vendor: 'Anthropic',
    configured: false,
    defaultModel: 'claude-sonnet-4-20250514',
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
  {
    id: 'custom',
    label: 'Custom OpenAI-Compatible',
    vendor: 'External Gateway',
    configured: false,
    defaultModel: 'gpt-4o-mini',
    models: ['gpt-4o-mini'],
    requiredEnvVars: ['CUSTOM_LLM_BASE_URL', 'CUSTOM_LLM_API_KEY', 'CUSTOM_LLM_MODEL'],
    supportsPdfDirect: false,
    supportsImages: true,
  },
];

export async function fetchLlmProviders(): Promise<ProvidersApiResponse> {
  try {
    const resp = await fetch('/api/llm/providers');
    const text = await resp.text();
    if (!resp.ok || !text) {
      return { defaultProvider: 'local', providers: FALLBACK_PROVIDERS };
    }
    const parsed = JSON.parse(text) as Partial<ProvidersApiResponse>;
    if (!Array.isArray(parsed.providers) || parsed.providers.length === 0) {
      return { defaultProvider: 'local', providers: FALLBACK_PROVIDERS };
    }
    const remoteProviders = parsed.providers.filter((p) => p.id !== 'local');
    return {
      defaultProvider: 'local',
      providers: [LOCAL_PROVIDER_STATUS, ...remoteProviders],
    };
  } catch {
    return { defaultProvider: 'local', providers: FALLBACK_PROVIDERS };
  }
}
