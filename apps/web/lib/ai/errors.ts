export type AIErrorCode =
  | 'QUOTA_EXCEEDED'
  | 'RATE_LIMITED'
  | 'TIMEOUT'
  | 'VALIDATION_FAILED'
  | 'NOT_CONFIGURED'
  | 'PAID_MODEL_BLOCKED'
  | 'PROVIDER_ERROR';

export class AIProviderError extends Error {
  readonly code: AIErrorCode;
  readonly provider: string;
  readonly status?: number;
  readonly retryable: boolean;
  readonly triggersFallback: boolean;

  constructor(
    message: string,
    opts: {
      code: AIErrorCode;
      provider: string;
      status?: number;
      retryable?: boolean;
      triggersFallback?: boolean;
      cause?: unknown;
    }
  ) {
    super(message, opts.cause !== undefined ? { cause: opts.cause } : undefined);
    this.name = 'AIProviderError';
    this.code = opts.code;
    this.provider = opts.provider;
    this.status = opts.status;
    this.retryable = opts.retryable ?? false;
    this.triggersFallback = opts.triggersFallback ?? true;
  }
}

export class QuotaError extends AIProviderError {
  constructor(provider: string, message = 'Provider quota exceeded', status?: number) {
    super(message, {
      code: 'QUOTA_EXCEEDED',
      provider,
      status,
      retryable: false,
      triggersFallback: true,
    });
    this.name = 'QuotaError';
  }
}

export class RateLimitError extends AIProviderError {
  constructor(provider: string, message = 'Provider rate limit hit', status = 429) {
    super(message, {
      code: 'RATE_LIMITED',
      provider,
      status,
      retryable: false,
      triggersFallback: true,
    });
    this.name = 'RateLimitError';
  }
}

export class TimeoutError extends AIProviderError {
  constructor(provider: string, timeoutMs: number, cause?: unknown) {
    super(`Provider request timed out after ${timeoutMs}ms`, {
      code: 'TIMEOUT',
      provider,
      retryable: true,
      triggersFallback: true,
      cause,
    });
    this.name = 'TimeoutError';
  }
}

export class ValidationError extends AIProviderError {
  constructor(provider: string, message: string, cause?: unknown) {
    super(message, {
      code: 'VALIDATION_FAILED',
      provider,
      retryable: false,
      triggersFallback: true,
      cause,
    });
    this.name = 'ValidationError';
  }
}

export class NotConfiguredError extends AIProviderError {
  constructor(provider: string, message?: string) {
    super(message ?? `Provider "${provider}" is missing API key or model configuration`, {
      code: 'NOT_CONFIGURED',
      provider,
      retryable: false,
      triggersFallback: true,
    });
    this.name = 'NotConfiguredError';
  }
}

export class PaidModelBlockedError extends AIProviderError {
  constructor(provider: string, model: string) {
    super(`Refusing non-free OpenRouter model "${model}" without explicit opt-in`, {
      code: 'PAID_MODEL_BLOCKED',
      provider,
      retryable: false,
      triggersFallback: true,
    });
    this.name = 'PaidModelBlockedError';
  }
}
