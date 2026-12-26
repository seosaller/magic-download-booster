import type { FullHdSource } from "./full-hd";
import { facebookStreams, type NativeSource } from "./facebook-streams";

export type FbResult = {
  ok: boolean;
  error?: string | undefined;
  title?: string | undefined;
  thumbnail?: string | undefined;
  links: { quality: string; url: string; size?: number | undefined }[];
  fullHd?: FullHdSource | undefined;
  sources?: NativeSource[] | undefined;
  extractedAt?: number | undefined;
  originalUrl?: string | undefined;
  audio?: string | undefined;
  render?:
    | {
        label: string;
        height: number;
        video: string;
        audio: string;
        size?: number | undefined;
      }
    | undefined;
};

export const MAX_PRIVATE_SOURCE_CHARS = 12_000_000;
export const PRIVATE_SOURCE_TEXTAREA_LIMIT = 20_000;

const FOCUS_THRESHOLD = 200_000;
const MARKER_WINDOW = 80_000;
const DASH_WINDOW = 400_000;
const MAX_MARKER_HITS = 8;
const VIDEO_MARKERS = [
  "playable_url",
  "dash_manifest",
  "representation_id",
  "hd_src",
  "sd_src",
  "browser_native_",
  "preferred_thumbnail",
] as const;

function safeFromCodePoint(value: number) {
  if (!Number.isInteger(value) || value <= 0 || value > 0x10ffff) return "\uFFFD";
  if (value >= 0xd800 && value <= 0xdfff) return "\uFFFD";
  try {
    return String.fromCodePoint(value);
  } catch {
    return "\uFFFD";
  }
}

function decodeNumericEntity(digits: string, radix: number) {
  if (!digits || digits.length > 8) return "\uFFFD";
  return safeFromCodePoint(Number.parseInt(digits, radix));
}

function decode(raw: string) {
  let s = raw.replace(/\\\//g, "/").replace(/\\u0025/g, "%");
  s = s.replace(/\\u([0-9a-fA-F]{4})/g, (_m, h) =>
    String.fromCharCode(parseInt(h, 16)),
  );
  try {
    s = decodeURIComponent(s.replace(/&amp;/g, "&"));
  } catch {
    s = s.replace(/&amp;/g, "&");
  }
  s = s
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, h) => decodeNumericEntity(h, 16))
    .replace(/&#(\d+);/g, (_m, d) => decodeNumericEntity(d, 10))
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
  return s;
}

function firstMatch(html: string, patterns: RegExp[]) {
  for (const re of patterns) {
    const m = html.match(re);
    if (m?.[1]) return decode(m[1]);
  }
  return undefined;
}

export function parseFacebookHtml(html: string): FbResult {
  try {
    if (typeof html !== "string" || !html) {
      return {
        ok: false,
        links: [],
        error:
          "No video was found at this link. The video must be public; private or login-only videos are not supported.",
      };
    }
    const hd = firstMatch(html, [
      /"browser_native_hd_url"\s*:\s*"([^"]+)"/,
      /"playable_url_quality_hd"\s*:\s*"([^"]+)"/,
      /hd_src_no_ratelimit\s*:\s*"([^"]+)"/,
      /hd_src\s*:\s*"([^"]+)"/,
      /"hd_src"\s*:\s*"([^"]+)"/,
    ]);
    const sd = firstMatch(html, [
      /"browser_native_sd_url"\s*:\s*"([^"]+)"/,
      /"playable_url"\s*:\s*"([^"]+)"/,
      /sd_src_no_ratelimit\s*:\s*"([^"]+)"/,
      /sd_src\s*:\s*"([^"]+)"/,
      /"sd_src"\s*:\s*"([^"]+)"/,
    ]);
    const thumbnail = firstMatch(html, [
      /"preferred_thumbnail":\{"image":\{"uri":"([^"]+)"/,
      /<meta[^>]+property="og:image"[^>]+content="([^"]+)"/,
      /<meta[^>]+content="([^"]+)"[^>]+property="og:image"/,
      /"thumbnailUrl":"([^"]+)"/,
      /"thumbnailImage":\{"uri":"([^"]+)"/,
      /"image":\{"uri":"([^"]+)"/,
    ]);
    const title =
      firstMatch(html, [
        /<meta property="og:title" content="([^"]+)"/,
        /<title[^>]*>([^<]+)<\/title>/,
      ]) ?? "Facebook video";

    const links: FbResult["links"] = [];
    if (hd?.startsWith("http")) links.push({ quality: "HD", url: hd });
    if (sd?.startsWith("http") && sd !== hd)
      links.push({ quality: "SD", url: sd });

    const sources = facebookStreams(html);
    if (!links.length && !sources.length)
      return {
        ok: false,
        links: [],
        error:
          "No video was found at this link. The video must be public; private or login-only videos are not supported.",
      };

    const render = sources.find(source => source.label === "4K" || source.label === "2K") ?? sources[0];
    return { ok: true, title, thumbnail, links, render, sources, audio: sources[0]?.audio, fullHd: sources.find(source => Math.min(source.width || source.height, source.height) === 1080) };
  } catch {
    return {
      ok: false,
      links: [],
      error:
        "No video was found at this link. The video must be public; private or login-only videos are not supported.",
    };
  }
}

function unescapeViewSource(html: string) {
  if (html.includes('"playable_url"') || html.includes('"dash_manifest') || html.includes('"browser_native_') || html.includes('"hd_src"')) return html;
  const escaped = html.includes("&quot;playable_url") || html.includes("&quot;dash_manifest") || html.includes("&quot;browser_native_") || html.includes("&quot;hd_src");
  if (!escaped) return html;
  return html
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function extractHeadBits(html: string) {
  const parts: string[] = [];
  const titleStart = html.indexOf("<title");
  if (titleStart >= 0) {
    const titleEnd = html.indexOf("</title>", titleStart);
    if (titleEnd > titleStart && titleEnd - titleStart < 2_000) {
      parts.push(html.slice(titleStart, titleEnd + 8));
    }
  }
  let from = 0;
  let found = 0;
  while (found < 40) {
    const start = html.indexOf("<meta", from);
    if (start < 0) break;
    const end = html.indexOf(">", start);
    if (end < 0) break;
    const tag = html.slice(start, end + 1);
    if (tag.includes("og:title") || tag.includes("og:image") || tag.includes("og:video")) parts.push(tag);
    from = end + 1;
    found += 1;
    if (start > 120_000 && found > 8) break;
  }
  for (const property of ["og:title", "og:image"]) {
    const index = html.indexOf(property);
    if (index >= 0) parts.push(html.slice(Math.max(0, index - 80), Math.min(html.length, index + 400)));
  }
  return parts.join("\n");
}

function mergeRanges(ranges: [number, number][]) {
  if (!ranges.length) return ranges;
  const sorted = [...ranges].sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [[sorted[0]![0], sorted[0]![1]]];
  for (const range of sorted.slice(1)) {
    const last = merged[merged.length - 1]!;
    if (range[0] <= last[1] + 1) last[1] = Math.max(last[1], range[1]);
    else merged.push([range[0], range[1]]);
  }
  return merged;
}

function extractRelevantHtml(html: string): string {
  if (html.length <= FOCUS_THRESHOLD) return html;
  const parts: string[] = [];
  const head = extractHeadBits(html);
  if (head) parts.push(head);
  const ranges: [number, number][] = [];
  for (const marker of VIDEO_MARKERS) {
    let from = 0;
    let hits = 0;
    const window = marker === "dash_manifest" ? DASH_WINDOW : MARKER_WINDOW;
    while (hits < MAX_MARKER_HITS) {
      const index = html.indexOf(marker, from);
      if (index < 0) break;
      ranges.push([
        Math.max(0, index - 2_000),
        Math.min(html.length, index + window),
      ]);
      from = index + marker.length;
      hits += 1;
    }
  }
  for (const [start, end] of mergeRanges(ranges)) parts.push(html.slice(start, end));
  return parts.length ? parts.join("\n") : html.slice(0, FOCUS_THRESHOLD);
}

export function parsePrivateFacebookHtml(
  html: string,
  notFoundMessage: string,
  tooLargeMessage = notFoundMessage,
): FbResult {
  try {
    if (typeof html !== "string" || !html.trim()) {
      return { ok: false, links: [], error: notFoundMessage };
    }
    if (html.length > MAX_PRIVATE_SOURCE_CHARS) {
      return { ok: false, links: [], error: tooLargeMessage };
    }
    const source = unescapeViewSource(html);
    const focused = extractRelevantHtml(source);
    const parsed = parseFacebookHtml(focused);
    if (!parsed.ok && focused !== source && source.length <= FOCUS_THRESHOLD * 2) {
      const fallback = parseFacebookHtml(source);
      if (fallback.ok) return { ...fallback, extractedAt: Date.now() };
    }
    if (!parsed.ok) {
      return { ok: false, links: [], error: notFoundMessage };
    }
    return { ...parsed, extractedAt: Date.now() };
  } catch {
    return { ok: false, links: [], error: notFoundMessage };
  }
}
