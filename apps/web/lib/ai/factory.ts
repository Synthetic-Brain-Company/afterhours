import type { ZodType } from 'zod';
import { isProviderConfigured, loadAIConfig, type AIConfig, type ProviderName } from '@/lib/config';
import { AIProviderError, NotConfiguredError } from './errors';
import { GeminiProvider } from './gemini';
import { GroqProvider } from './groq';
import { OpenRouterProvider } from './openrouter';
import type { AIProvider, GenerationOptions } from './provider';

export interface StructuredGenerationResult<T> {
  data: T;
  provider: ProviderName;
  model: string;
  fallbackTriggered: boolean;
  attempts: Array<{ provider: ProviderName; errorCode?: string }>;
}

/**
 * Ephemeral in-process provider counters (non-identifying operational telemetry only).
 * Resets on process restart; never stores visitor prompts or personal metadata.
 */
const quotaTelemetry = {
  requests: { gemini: 0, groq: 0, openrouter: 0 },
  quotaHits: { gemini: 0, groq: 0, openrouter: 0 },
  fallbacks: 0,
};

export function getQuotaTelemetrySnapshot() {
  return {
    requests: { ...quotaTelemetry.requests },
    quotaHits: { ...quotaTelemetry.quotaHits },
    fallbacks: quotaTelemetry.fallbacks,
  };
}

export function createProvider(
  name: ProviderName,
  config: AIConfig,
  fetchImpl?: typeof fetch
): AIProvider {
  if (!isProviderConfigured(config, name)) {
    throw new NotConfiguredError(name);
  }

  const shared = {
    timeoutMs: config.requestTimeoutMs,
    maxOutputTokens: config.maxOutputTokens,
    maxRetries: config.maxRetries,
    fetchImpl,
  };

  if (name === 'gemini') {
    return new GeminiProvider({
      apiKey: config.gemini.apiKey,
      model: config.gemini.model,
      ...shared,
    });
  }

  if (name === 'groq') {
    return new GroqProvider({
      apiKey: config.groq.apiKey,
      model: config.groq.model,
      ...shared,
    });
  }

  return new OpenRouterProvider({
    apiKey: config.openrouter.apiKey,
    model: config.openrouter.model,
    allowPaidModels: config.allowPaidOpenRouter,
    ...shared,
  });
}

export function getConfiguredProviderChain(config: AIConfig): ProviderName[] {
  const ordered: ProviderName[] = [config.primaryProvider];
  if (config.fallbackProvider && config.fallbackProvider !== config.primaryProvider) {
    ordered.push(config.fallbackProvider);
  }
  return ordered.filter((name) => isProviderConfigured(config, name));
}

export async function generateStructuredWithFallback<T>(opts: {
  prompt: string;
  schema: ZodType<T>;
  options?: GenerationOptions;
  config?: AIConfig;
  providers?: AIProvider[];
  fetchImpl?: typeof fetch;
}): Promise<StructuredGenerationResult<T>> {
  const config = opts.config ?? loadAIConfig();
  const chain: AIProvider[] = opts.providers
    ? opts.providers
    : getConfiguredProviderChain(config).map((name) =>
        createProvider(name, config, opts.fetchImpl)
      );

  if (chain.length === 0) {
    throw new NotConfiguredError(
      config.primaryProvider,
      'No AI providers are configured with both an API key and model name.'
    );
  }

  const attempts: Array<{ provider: ProviderName; errorCode?: string }> = [];
  let lastError: unknown;

  for (let i = 0; i < chain.length; i++) {
    const provider = chain[i];
    quotaTelemetry.requests[provider.name] += 1;

    try {
      const data = await provider.generateStructuredOutput(
        opts.prompt,
        opts.schema,
        opts.options
      );
      attempts.push({ provider: provider.name });
      return {
        data,
        provider: provider.name,
        model: provider.model,
        fallbackTriggered: i > 0,
        attempts,
      };
    } catch (error) {
      lastError = error;
      const aiErr = error instanceof AIProviderError ? error : undefined;
      attempts.push({
        provider: provider.name,
        errorCode: aiErr?.code ?? 'PROVIDER_ERROR',
      });

      if (aiErr && (aiErr.code === 'QUOTA_EXCEEDED' || aiErr.code === 'RATE_LIMITED')) {
        quotaTelemetry.quotaHits[provider.name] += 1;
      }

      const canFallback = i < chain.length - 1 && (aiErr ? aiErr.triggersFallback : true);
      if (canFallback) {
        quotaTelemetry.fallbacks += 1;
        continue;
      }

      throw error;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new AIProviderError('All configured AI providers failed', {
        code: 'PROVIDER_ERROR',
        provider: config.primaryProvider,
        triggersFallback: false,
      });
}
