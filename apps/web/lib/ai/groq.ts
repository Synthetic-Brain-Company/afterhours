import type { ZodType } from 'zod';
import { AIProviderError, NotConfiguredError } from './errors';
import { extractAndValidateJson, fetchProviderJson } from './http';
import type { AIProvider, GenerationOptions } from './provider';

interface OpenAICompatResponse {
  choices?: Array<{
    message?: {
      content?: string | null;
    };
  }>;
}

export class GroqProvider implements AIProvider {
  readonly name = 'groq' as const;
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
      throw new NotConfiguredError('groq');
    }
  }

  private async callChatCompletions(
    prompt: string,
    opts: GenerationOptions & { jsonMode: boolean }
  ): Promise<string> {
    this.assertConfigured();

    const messages: Array<{ role: 'system' | 'user'; content: string }> = [];
    if (opts.systemPrompt) {
      messages.push({ role: 'system', content: opts.systemPrompt });
    } else if (opts.jsonMode) {
      messages.push({
        role: 'system',
        content: 'Respond with valid JSON only. No markdown fences or commentary.',
      });
    }
    messages.push({ role: 'user', content: prompt });

    const body: Record<string, unknown> = {
      model: this.model,
      messages,
      temperature: opts.temperature ?? 0.2,
      max_tokens: opts.maxOutputTokens ?? this.defaultMaxOutputTokens,
    };

    if (opts.jsonMode) {
      body.response_format = { type: 'json_object' };
    }

    const payload = (await fetchProviderJson({
      provider: this.name,
      url: 'https://api.groq.com/openai/v1/chat/completions',
      timeoutMs: opts.timeoutMs ?? this.defaultTimeoutMs,
      maxRetries: this.maxRetries,
      fetchImpl: this.fetchImpl,
      init: {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify(body),
      },
    })) as OpenAICompatResponse;

    const text = payload.choices?.[0]?.message?.content?.trim();
    if (!text) {
      throw new AIProviderError('Groq returned an empty response', {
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
    const raw = await this.callChatCompletions(prompt, { ...options, jsonMode: true });
    return extractAndValidateJson(this.name, raw, schema);
  }

  async generateText(prompt: string, options: GenerationOptions = {}): Promise<string> {
    return this.callChatCompletions(prompt, { ...options, jsonMode: false });
  }
}
