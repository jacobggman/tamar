import type { AssetManifest, AvatarPreset } from '../types/companion';

export const DEFAULT_AVATAR_PRESET: AvatarPreset = {
  id: 'tamar',
  name: 'תמר',
  subtitle: 'קלאסית עם אוזניות',
  idle: null,
  listening: null,
  celebrating: null,
};

export const EMPTY_MANIFEST: AssetManifest = {
  idle: null,
  listening: null,
  celebrating: null,
  hourCompleteAudio: null,
  avatars: [DEFAULT_AVATAR_PRESET],
};

/**
 * Resolves a manifest asset path cleanly for both local dev and GitHub Pages subpaths
 * (e.g., `https://user.github.io/tamar/` with `base: './'`).
 */
export function resolveAssetUrl(rawPath: string | null | undefined): string | null {
  if (!rawPath || typeof rawPath !== 'string') {
    return null;
  }

  const trimmed = rawPath.trim();
  if (!trimmed) {
    return null;
  }

  if (/^(https?:|data:|blob:)/i.test(trimmed)) {
    return trimmed;
  }

  const cleaned = trimmed.replace(/^\/+/, '').replace(/^\.\//, '');
  return `./${cleaned}`;
}

interface RawAvatarPreset {
  id?: unknown;
  name?: unknown;
  subtitle?: unknown;
  idle?: unknown;
  listening?: unknown;
  celebrating?: unknown;
}

interface RawAssetManifest {
  idle?: unknown;
  listening?: unknown;
  celebrating?: unknown;
  hourCompleteAudio?: unknown;
  avatars?: unknown;
}

function normalizeAvatarPreset(raw: RawAvatarPreset, index: number): AvatarPreset | null {
  const id =
    typeof raw.id === 'string' && raw.id.trim()
      ? raw.id.trim()
      : index === 0
        ? 'tamar'
        : `companion-${index + 1}`;
  const name =
    typeof raw.name === 'string' && raw.name.trim()
      ? raw.name.trim()
      : index === 0
        ? 'תמר'
        : `מלווה ${index + 1}`;
  const subtitle =
    typeof raw.subtitle === 'string' && raw.subtitle.trim() ? raw.subtitle.trim() : undefined;

  return {
    id,
    name,
    subtitle,
    idle: resolveAssetUrl(typeof raw.idle === 'string' ? raw.idle : null),
    listening: resolveAssetUrl(typeof raw.listening === 'string' ? raw.listening : null),
    celebrating: resolveAssetUrl(typeof raw.celebrating === 'string' ? raw.celebrating : null),
  };
}

export async function loadAssetManifest(): Promise<AssetManifest> {
  try {
    const response = await fetch('./assets/manifest.json', {
      cache: 'no-cache',
    });

    if (!response.ok) {
      return EMPTY_MANIFEST;
    }

    const data = (await response.json()) as RawAssetManifest;

    const topIdle = resolveAssetUrl(typeof data.idle === 'string' ? data.idle : null);
    const topListening = resolveAssetUrl(
      typeof data.listening === 'string' ? data.listening : null,
    );
    const topCelebrating = resolveAssetUrl(
      typeof data.celebrating === 'string' ? data.celebrating : null,
    );
    const hourCompleteAudio = resolveAssetUrl(
      typeof data.hourCompleteAudio === 'string' ? data.hourCompleteAudio : null,
    );

    const parsedAvatars: AvatarPreset[] = Array.isArray(data.avatars)
      ? data.avatars
          .filter((item): item is RawAvatarPreset => Boolean(item && typeof item === 'object'))
          .map((item, idx) => normalizeAvatarPreset(item, idx))
          .filter((item): item is AvatarPreset => item !== null)
      : [];

    const avatars: AvatarPreset[] =
      parsedAvatars.length > 0
        ? parsedAvatars
        : [
            {
              id: 'tamar',
              name: 'תמר',
              subtitle: 'קלאסית עם אוזניות',
              idle: topIdle,
              listening: topListening,
              celebrating: topCelebrating,
            },
          ];

    return {
      idle: topIdle ?? avatars[0]?.idle ?? null,
      listening: topListening ?? avatars[0]?.listening ?? null,
      celebrating: topCelebrating ?? avatars[0]?.celebrating ?? null,
      hourCompleteAudio,
      avatars,
    };
  } catch {
    return EMPTY_MANIFEST;
  }
}

export function preloadImage(url: string | null): Promise<boolean> {
  if (!url) {
    return Promise.resolve(false);
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(true);
    img.onerror = () => resolve(false);
    img.src = url;
  });
}
