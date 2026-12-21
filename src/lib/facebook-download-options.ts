import type { NativeSource } from "./facebook-streams";

export function isFullHdQuality(quality: string): boolean {
  return /1080\s*p?\b|full[\s-]*hd|\bfhd\b/i.test(quality);
}

export function visibleDownloadLinks<T extends { quality: string }>(links: T[]): T[] {
  return links.filter(link => !isFullHdQuality(link.quality));
}

export function visibleNativeSources(sources: NativeSource[]): NativeSource[] {
  return sources.filter(source => !isFullHdQuality(source.label) && source.height !== 1080 && Math.min(source.width ?? 0, source.height) > 1080);
}
const isTwoKOrHigher = (width: number | undefined, height: number) => Math.min(width || height, height) >= 1440;

export type FullHdReplacement<T> = { kind: "native"; source: NativeSource } | { kind: "link"; link: T };

/** When no direct HD link is available, pick a 720p (or fastest) native DASH stream so video download stays available. */
export function fallbackVideoSource<T extends { quality: string }>(sources: NativeSource[], links: T[]): NativeSource | undefined {
  if (visibleDownloadLinks(links).some(link => /^hd$/i.test(link.quality))) return undefined;
  if (visibleNativeSources(sources).length > 0) return undefined;
  const edge = (source: NativeSource) => Math.min(source.width || source.height, source.height);
  const hd720OrLess = sources.filter(source => edge(source) <= 720).sort((a, b) => edge(b) - edge(a));
  if (hd720OrLess[0]) return hd720OrLess[0];
  return [...sources].sort((a, b) => edge(a) - edge(b))[0];
}
