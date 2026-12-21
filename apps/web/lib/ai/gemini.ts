import type { ZodType } from 'zod';
import { AIProviderError, NotConfiguredError, ValidationError } from './errors';
import { extractAndValidateJson, fetchProviderJson } from './http';
import type { AIProvider, GenerationOptions } from './provider';

interface GeminiResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
  }>;
}

export class GeminiProvider implements AIProvider {
  readonly name = 'gemini' as const;
  readonly model: string;
  private readonly apiKey: string;
  private readonly defaultTimeoutMs: number;
  private readonly defaultMaxOutputTokens: number;
  private readonly maxRetries: number;
  private readonly fetchImpl?: typeof fetch;

  constructor(opts: {
    apiKey: string;
    model: string;
    timeoutMs?: number;
    maxOutputTokens?: number;
    maxRetries?: number;
    fetchImpl?: typeof fetch;
  }) {
    this.apiKey = opts.apiKey;
    this.model = opts.model;
    this.defaultTimeoutMs = opts.timeoutMs ?? 8_000;
    this.defaultMaxOutputTokens = opts.maxOutputTokens ?? 700;
    this.maxRetries = opts.maxRetries ?? 1;
    this.fetchImpl = opts.fetchImpl;
  }

  private assertConfigured(): void {
    if (!this.apiKey || !this.model) {
      throw new NotConfiguredError('gemini');
    }
  }

  private async callGenerateContent(
    prompt: string,
    opts: GenerationOptions & { jsonMode: boolean }
  ): Promise<string> {
    this.assertConfigured();

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      this.model
    )}:generateContent`;

    const generationConfig: Record<string, unknown> = {
      temperature: opts.temperature ?? 0.2,
      maxOutputTokens: opts.maxOutputTokens ?? this.defaultMaxOutputTokens,
    };

    if (opts.jsonMode) {
      generationConfig.responseMimeType = 'application/json';
      if (opts.nativeSchema) {
        generationConfig.responseSchema = opts.nativeSchema;
      }
    }

    const body: Record<string, unknown> = {
      contents: [
        {
          role: 'user',
          parts: [{ text: prompt }],
        },
      ],
      generationConfig,
    };

    if (opts.systemPrompt) {
      body.systemInstruction = {
        parts: [{ text: opts.systemPrompt }],
      };
    }

    const payload = (await fetchProviderJson({
      provider: this.name,
      url,
      timeoutMs: opts.timeoutMs ?? this.defaultTimeoutMs,
      maxRetries: this.maxRetries,
      fetchImpl: this.fetchImpl,
      init: {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': this.apiKey,
        },
        body: JSON.stringify(body),
      },
    })) as GeminiResponse;

    const text = payload.candidates?.[0]?.content?.parts
      ?.map((p) => p.text ?? '')
      .join('')
      .trim();

    if (!text) {
      throw new AIProviderError('Gemini returned an empty response', {
        code: 'PROVIDER_ERROR',
        provider: this.name,
      });
    }

    return text;
  }

  async generateStructuredOutput<T>(
    prompt: string,
    schema: ZodType<T>,
    options: GenerationOptions = {}
  ): Promise<T> {
    const raw = await this.callGenerateContent(prompt, { ...options, jsonMode: true });
    try {
      return extractAndValidateJson(this.name, raw, schema);
    } catch (error) {
      if (error instanceof ValidationError) {
        throw error;
      }
      throw new ValidationError(this.name, 'Gemini structured output failed validation', error);
    }
  }

  async generateText(prompt: string, options: GenerationOptions = {}): Promise<string> {
    return this.callGenerateContent(prompt, { ...options, jsonMode: false });
  }
}
