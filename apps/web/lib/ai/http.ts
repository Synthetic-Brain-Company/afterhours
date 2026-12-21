import { AIProviderError, QuotaError, RateLimitError, TimeoutError, ValidationError } from './errors';
import type { ZodType } from 'zod';

export interface FetchJsonOptions {
  provider: string;
  url: string;
  init: RequestInit;
  timeoutMs: number;
  maxRetries: number;
  fetchImpl?: typeof fetch;
}

function isQuotaMessage(bodyText: string): boolean {
  return /quota|resource_exhausted|insufficient_quota|credit|billing/i.test(bodyText);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function fetchProviderJson(opts: FetchJsonOptions): Promise<unknown> {
  const doFetch = opts.fetchImpl ?? fetch;
  let lastError: unknown;

  for (let attempt = 0; attempt <= opts.maxRetries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), opts.timeoutMs);

    try {
      const response = await doFetch(opts.url, {
        ...opts.init,
        signal: controller.signal,
      });

      clearTimeout(timer);

      if (response.ok) {
        return await response.json();
      }

      const errorText = await response.text().catch(() => '');

      if (response.status === 429) {
        if (isQuotaMessage(errorText)) {
          throw new QuotaError(opts.provider, `${opts.provider} quota exceeded (HTTP 429)`, 429);
        }
        throw new RateLimitError(opts.provider, `${opts.provider} rate limited (HTTP 429)`, 429);
      }

      if (response.status === 402 || (response.status === 403 && isQuotaMessage(errorText))) {
        throw new QuotaError(opts.provider, `${opts.provider} quota/credit limit (${response.status})`, response.status);
      }

      if (response.status >= 500 && attempt < opts.maxRetries) {
        lastError = new AIProviderError(`${opts.provider} server error (${response.status})`, {
          code: 'PROVIDER_ERROR',
          provider: opts.provider,
          status: response.status,
          retryable: true,
        });
        const backoffMs = 250 * 2 ** attempt + Math.floor(Math.random() * 120);
        await sleep(backoffMs);
        continue;
      }

      throw new AIProviderError(
        `${opts.provider} request failed with HTTP ${response.status}`,
        {
          code: 'PROVIDER_ERROR',
          provider: opts.provider,
          status: response.status,
          retryable: false,
          triggersFallback: response.status >= 500 || response.status === 404,
        }
      );
    } catch (error) {
      clearTimeout(timer);

      if (error instanceof AIProviderError) {
        throw error;
      }

      if (error instanceof DOMException && error.name === 'AbortError') {
        lastError = new TimeoutError(opts.provider, opts.timeoutMs, error);
      } else if (error instanceof Error && error.name === 'AbortError') {
        lastError = new TimeoutError(opts.provider, opts.timeoutMs, error);
      } else {
        lastError = new AIProviderError(`${opts.provider} network request failed`, {
          code: 'PROVIDER_ERROR',
          provider: opts.provider,
          retryable: true,
          cause: error,
        });
      }

      if (attempt < opts.maxRetries) {
        const backoffMs = 250 * 2 ** attempt + Math.floor(Math.random() * 120);
        await sleep(backoffMs);
        continue;
      }

      throw lastError;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new AIProviderError(`${opts.provider} request exhausted retries`, {
        code: 'PROVIDER_ERROR',
        provider: opts.provider,
      });
}

export function extractAndValidateJson<T>(
  provider: string,
  rawText: string,
  schema: ZodType<T>
): T {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(cleaned);
  } catch (err) {
    throw new ValidationError(provider, `${provider} returned invalid JSON`, err);
  }

  const result = schema.safeParse(parsedJson);
  if (!result.success) {
    const summary = result.error.issues
      .slice(0, 4)
      .map((i) => `${i.path.join('.') || 'root'}: ${i.message}`)
      .join('; ');
    throw new ValidationError(provider, `${provider} output failed schema validation: ${summary}`, result.error);
  }

  return result.data;
}
