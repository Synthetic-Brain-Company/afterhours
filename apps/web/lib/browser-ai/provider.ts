import type { BrowserAIDiagnostic, MusicPreferences } from './schemas';

export type InferenceBackend = 'webgpu' | 'wasm' | 'rules';

export interface ModelLoadProgress {
  status: 'detecting' | 'downloading' | 'loading' | 'ready' | 'fallback';
  progress: number; // 0..100
  file?: string;
  backend?: InferenceBackend;
  message?: string;
}

export interface MusicUnderstandingWithDiagnostics {
  preferences: MusicPreferences;
  diagnostic: BrowserAIDiagnostic;
}

export interface MusicUnderstandingProvider {
  readonly id: string;
  readonly modelId: string | null;
  readonly backend: InferenceBackend;
  initialise(onProgress?: (progress: ModelLoadProgress) => void): Promise<void>;
  analyse(text: string): Promise<MusicPreferences>;
  analyseWithDiagnostics?(text: string): Promise<MusicUnderstandingWithDiagnostics>;
  embedTexts?(texts: string[]): Promise<number[][]>;
  dispose?(): Promise<void>;
}
