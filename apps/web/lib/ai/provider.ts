import type { ZodType } from 'zod';
import type { ProviderName } from '@/lib/config';

export interface GenerationOptions {
  timeoutMs?: number;
  maxOutputTokens?: number;
  temperature?: number;
  /** Optional provider-native JSON schema hint (used by Gemini responseSchema). */
  nativeSchema?: unknown;
  systemPrompt?: string;
}

export interface AIProvider {
  readonly name: ProviderName;
  readonly model: string;
  generateStructuredOutput<T>(
    prompt: string,
    schema: ZodType<T>,
    options?: GenerationOptions
  ): Promise<T>;
  generateText(prompt: string, options?: GenerationOptions): Promise<string>;
}
