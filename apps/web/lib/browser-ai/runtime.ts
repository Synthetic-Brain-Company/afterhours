export interface RuntimeCapabilities {
  hasWindow: boolean;
  hasWebGPU: boolean;
  hasWasm: boolean;
  deviceMemoryGb: number | null;
  lowMemory: boolean;
  recommendedBackend: 'webgpu' | 'wasm' | 'rules';
}

export async function detectRuntimeCapabilities(): Promise<RuntimeCapabilities> {
  const hasWindow = typeof window !== 'undefined' && typeof navigator !== 'undefined';
  if (!hasWindow) {
    return {
      hasWindow: false,
      hasWebGPU: false,
      hasWasm: false,
      deviceMemoryGb: null,
      lowMemory: false,
      recommendedBackend: 'rules',
    };
  }

  const hasWasm = typeof WebAssembly === 'object' && typeof WebAssembly.instantiate === 'function';
  const nav = navigator as Navigator & {
    deviceMemory?: number;
    gpu?: { requestAdapter?: () => Promise<unknown | null> };
  };
  const deviceMemoryGb =
    typeof nav.deviceMemory === 'number' && Number.isFinite(nav.deviceMemory)
      ? nav.deviceMemory
      : null;
  const lowMemory = deviceMemoryGb !== null && deviceMemoryGb < 2;

  let hasWebGPU = false;
  if (!lowMemory && nav.gpu && typeof nav.gpu.requestAdapter === 'function') {
    try {
      const adapter = await withTimeout(nav.gpu.requestAdapter(), 2_000, 'WebGPU probe timed out');
      hasWebGPU = Boolean(adapter);
    } catch {
      hasWebGPU = false;
    }
  }

  const recommendedBackend = lowMemory
    ? 'rules'
    : hasWebGPU
    ? 'webgpu'
    : hasWasm
    ? 'wasm'
    : 'rules';

  return {
    hasWindow,
    hasWebGPU,
    hasWasm,
    deviceMemoryGb,
    lowMemory,
    recommendedBackend,
  };
}

export function withTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return new Promise<T>((resolve, reject) => {
    timer = setTimeout(() => reject(new Error(message)), timeoutMs);
    promise.then(
      (value) => {
        if (timer) clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        if (timer) clearTimeout(timer);
        reject(error);
      }
    );
  });
}
