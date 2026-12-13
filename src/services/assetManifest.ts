import type { AssetManifest, AvatarPreset } from '../types/companion';

export const DEFAULT_AVATAR_PRESET: AvatarPreset = {
  id: 'tamar',
  type: 'photo',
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
  halfHourCompleteAudio: null,
  avatars: [DEFAULT_AVATAR_PRESET],
};

/**
 * Resolves a manifest asset path cleanly into an absolute URL anchored to `document.baseURI`
 * (or `./` during non-DOM contexts). Returning an absolute URL guarantees assets load reliably
 * on GitHub Pages subpaths (`https://user.github.io/tamar/`) AND inside `about:blank` Document
 * Picture-in-Picture portal windows!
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
  const relative = `./${cleaned}`;

  if (typeof document !== 'undefined' && document.baseURI) {
    try {
      return new URL(relative, document.baseURI).href;
    } catch {
      return relative;
    }
  }

  return relative;
}

function sanitizeAspectRatio(raw: unknown): string | undefined {
  if (typeof raw !== 'string') {
    return undefined;
  }
  const trimmed = raw.trim().replace(':', '/');
  if (/^\d+(\.\d+)?\s*\/\s*\d+(\.\d+)?$/.test(trimmed)) {
    return trimmed;
  }
  return undefined;
}

interface RawAvatarPreset {
  id?: unknown;
  type?: unknown;
  name?: unknown;
  subtitle?: unknown;
  idle?: unknown;
  listening?: unknown;
  celebrating?: unknown;
  idleVideo?: unknown;
  halfHourVideo?: unknown;
  celebratingVideo?: unknown;
  poster?: unknown;
  aspectRatio?: unknown;
  objectPosition?: unknown;
  hasBuiltInAudio?: unknown;
}

interface RawAssetManifest {
  idle?: unknown;
  listening?: unknown;
  celebrating?: unknown;
  hourCompleteAudio?: unknown;
  halfHourCompleteAudio?: unknown;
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

  const idleVideo = resolveAssetUrl(typeof raw.idleVideo === 'string' ? raw.idleVideo : null);
  const halfHourVideo = resolveAssetUrl(
    typeof raw.halfHourVideo === 'string' ? raw.halfHourVideo : null,
  );
  const celebratingVideo = resolveAssetUrl(
    typeof raw.celebratingVideo === 'string' ? raw.celebratingVideo : null,
  );
  const poster = resolveAssetUrl(typeof raw.poster === 'string' ? raw.poster : null);

  const isVideo = raw.type === 'video' || Boolean(idleVideo || halfHourVideo || celebratingVideo);

  const idle = resolveAssetUrl(typeof raw.idle === 'string' ? raw.idle : null) ?? poster;
  const listening = resolveAssetUrl(typeof raw.listening === 'string' ? raw.listening : null) ?? poster;
  const celebrating =
    resolveAssetUrl(typeof raw.celebrating === 'string' ? raw.celebrating : null) ?? poster;

  const hasBuiltInAudio =
    typeof raw.hasBuiltInAudio === 'boolean'
      ? raw.hasBuiltInAudio
      : isVideo && Boolean(celebratingVideo || halfHourVideo);

  const objectPosition =
    typeof raw.objectPosition === 'string' && raw.objectPosition.trim()
      ? raw.objectPosition.trim()
      : undefined;

  return {
    id,
    type: isVideo ? 'video' : 'photo',
    name,
    subtitle,
    idle,
    listening,
    celebrating,
    idleVideo,
    halfHourVideo,
    celebratingVideo,
    poster: poster ?? idle,
    aspectRatio: sanitizeAspectRatio(raw.aspectRatio),
    objectPosition,
    hasBuiltInAudio,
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
    const halfHourCompleteAudio = resolveAssetUrl(
      typeof data.halfHourCompleteAudio === 'string' ? data.halfHourCompleteAudio : null,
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
              type: 'photo',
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
      halfHourCompleteAudio,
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
