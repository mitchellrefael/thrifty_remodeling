const DEFAULT_FALLBACK_IMAGE =
  '/images/watch-vintage.jpg';

const SAFE_DATA_IMAGE_RE =
  /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i;

/**
 * Validates that an image URL uses an allow-listed safe scheme:
 * - local static asset path (`/src/assets/...`)
 * - HTTPS URL (`https://...`)
 * - safe raster base64 image data URI (`data:image/png|jpeg|webp|gif;base64,...`)
 * Explicitly rejects `javascript:`, `vbscript:`, `data:text/html`, and SVG data URIs.
 */
export function isSafeMediaUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 4_000_000) return false;

  if (trimmed.startsWith('/src/assets/') || trimmed.startsWith('/images/')) {
    return !trimmed.includes('..');
  }
  if (trimmed.startsWith('https://')) {
    try {
      const parsed = new URL(trimmed);
      return parsed.protocol === 'https:';
    } catch {
      return false;
    }
  }
  if (SAFE_DATA_IMAGE_RE.test(trimmed)) {
    return true;
  }
  return false;
}

export function sanitizeImageSrc(
  raw: unknown,
  fallback: string = DEFAULT_FALLBACK_IMAGE
): string {
  return isSafeMediaUrl(raw) ? raw.trim() : fallback;
}

export function sanitizeBoundedText(
  raw: unknown,
  maxLength: number,
  fallback = ''
): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, maxLength);
}

export function parsePositiveFiniteAmount(
  raw: unknown,
  max = 1_000_000
): number | null {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0 || num > max) {
    return null;
  }
  return Math.round(num);
}
