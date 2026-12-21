export const IN_BROWSER_MODEL_ID = 'Xenova/all-MiniLM-L6-v2';

export interface AppRuntimeConfig {
  aiMode: 'in_browser';
  aiEngine: 'transformers.js';
  defaultModelId: string;
  externalInferenceApis: false;
  rateLimitMaxRequests: number;
  rateLimitWindowMs: number;
}

export function loadAppConfig(): AppRuntimeConfig {
  return {
    aiMode: 'in_browser',
    aiEngine: 'transformers.js',
    defaultModelId: IN_BROWSER_MODEL_ID,
    externalInferenceApis: false,
    rateLimitMaxRequests: 15,
    rateLimitWindowMs: 60_000,
  };
}
