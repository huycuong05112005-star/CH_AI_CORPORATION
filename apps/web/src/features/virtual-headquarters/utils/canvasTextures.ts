import * as THREE from 'three';

const textureCache = new Map<string, THREE.CanvasTexture>();

export interface SignTextureOptions {
  cacheKey: string;
  badge: string;
  title: string;
  subtitle: string;
  accentHex: string;
  isDark?: boolean;
}

export function getOrCreateSignTexture(opts: SignTextureOptions): THREE.CanvasTexture {
  const existing = textureCache.get(opts.cacheKey);
  if (existing) {
    return existing;
  }

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const bg = opts.isDark ? '#0f172a' : '#ffffff';
    const fg = opts.isDark ? '#f8fafc' : '#0f172a';
    const muted = opts.isDark ? '#94a3b8' : '#475569';

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Accent bar on left
    ctx.fillStyle = opts.accentHex;
    ctx.fillRect(0, 0, 14, canvas.height);

    // Outer subtle border
    ctx.strokeStyle = opts.isDark ? '#334155' : '#cbd5e1';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, canvas.width - 4, canvas.height - 4);

    // Top badge pill
    ctx.fillStyle = opts.accentHex;
    ctx.font = 'bold 22px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(opts.badge.slice(0, 28), 28, 36);

    // Primary Title
    ctx.fillStyle = fg;
    ctx.font = 'bold 30px Inter, system-ui, sans-serif';
    ctx.fillText(opts.title.slice(0, 28), 28, 76);

    // Subtitle
    ctx.fillStyle = muted;
    ctx.font = '20px Inter, system-ui, sans-serif';
    ctx.fillText(opts.subtitle.slice(0, 44), 28, 108);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  textureCache.set(opts.cacheKey, texture);
  return texture;
}

export function disposeCachedSignTextures(): void {
  for (const texture of textureCache.values()) {
    texture.dispose();
  }
  textureCache.clear();
}
