import { z } from 'zod';

const ProviderNameSchema = z.enum(['gemini', 'groq', 'openrouter']);
export type ProviderName = z.infer<typeof ProviderNameSchema>;

const EnvSchema = z.object({
  AI_PRIMARY_PROVIDER: ProviderNameSchema.default('gemini'),
  AI_FALLBACK_PROVIDER: z
    .union([ProviderNameSchema, z.literal('')])
    .optional()
    .transform((v) => (v ? v : undefined)),
  AI_ALLOW_PAID_OPENROUTER: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),

  GEMINI_API_KEY: z.string().trim().optional().default(''),
  GEMINI_MODEL: z.string().trim().optional().default(''),

  GROQ_API_KEY: z.string().trim().optional().default(''),
  GROQ_MODEL: z.string().trim().optional().default(''),

  OPENROUTER_API_KEY: z.string().trim().optional().default(''),
  OPENROUTER_MODEL: z.string().trim().optional().default(''),
});

export interface AIConfig {
  primaryProvider: ProviderName;
  fallbackProvider?: ProviderName;
  allowPaidOpenRouter: boolean;
  gemini: { apiKey: string; model: string };
  groq: { apiKey: string; model: string };
  openrouter: { apiKey: string; model: string };
  requestTimeoutMs: number;
  maxOutputTokens: number;
  maxRetries: number;
  rateLimitMaxRequests: number;
  rateLimitWindowMs: number;
}

export function loadAIConfig(env: Record<string, string | undefined> = process.env): AIConfig {
  const parsed = EnvSchema.safeParse(env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid AI configuration: ${issues}`);
  }

  return {
    primaryProvider: parsed.data.AI_PRIMARY_PROVIDER,
    fallbackProvider: parsed.data.AI_FALLBACK_PROVIDER,
    allowPaidOpenRouter: parsed.data.AI_ALLOW_PAID_OPENROUTER,
    gemini: {
      apiKey: parsed.data.GEMINI_API_KEY,
      model: parsed.data.GEMINI_MODEL,
    },
    groq: {
      apiKey: parsed.data.GROQ_API_KEY,
      model: parsed.data.GROQ_MODEL,
    },
    openrouter: {
      apiKey: parsed.data.OPENROUTER_API_KEY,
      model: parsed.data.OPENROUTER_MODEL,
    },
    requestTimeoutMs: 8_000,
    maxOutputTokens: 700,
    maxRetries: 1,
    rateLimitMaxRequests: 15,
    rateLimitWindowMs: 60_000,
  };
}

export function isProviderConfigured(config: AIConfig, name: ProviderName): boolean {
  const entry = config[name];
  return Boolean(entry.apiKey && entry.model);
}
