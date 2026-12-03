export interface WebGLCapabilityResult {
  supported: boolean;
  prefersReducedMotion: boolean;
  isMobileViewport: boolean;
  reason: string | null;
}

export function detectWebGL2Capability(): WebGLCapabilityResult {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return {
      supported: false,
      prefersReducedMotion: false,
      isMobileViewport: false,
      reason: 'Browser DOM is unavailable.'
    };
  }

  const prefersReducedMotion =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isMobileViewport = window.innerWidth > 0 && window.innerWidth < 768;

  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2', {
      failIfMajorPerformanceCaveat: false
    });
    if (!gl) {
      return {
        supported: false,
        prefersReducedMotion,
        isMobileViewport,
        reason: 'WebGL 2 rendering context is unavailable on this browser or device.'
      };
    }

    return {
      supported: true,
      prefersReducedMotion,
      isMobileViewport,
      reason: null
    };
  } catch {
    return {
      supported: false,
      prefersReducedMotion,
      isMobileViewport,
      reason: 'WebGL 2 initialization threw an environment exception.'
    };
  }
}
