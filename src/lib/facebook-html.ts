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
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_m, d) => String.fromCodePoint(parseInt(d, 10)))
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
}

function extractRelevantHtml(html: string): string {
  if (html.length <= 200_000) return html;
  const parts: string[] = [];
  const headMatches = html.match(/<(?:title\b[^>]*>[\s\S]*?<\/title>|meta\b[^>]*>)/gi);
  if (headMatches) parts.push(headMatches.join("\n"));
  const marker = /playable_url|dash_manifest|representation_id|hd_src|sd_src|browser_native_|preferred_thumbnail/;
  for (const script of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) {
    const body = script[1];
    if (body && marker.test(body)) parts.push(body);
  }
  return parts.length ? parts.join("\n") : html;
}

export function parsePrivateFacebookHtml(html: string, notFoundMessage: string): FbResult {
  const focused = extractRelevantHtml(html);
  const parsed = parseFacebookHtml(focused);
  if (!parsed.ok && focused !== html) {
    const fallback = parseFacebookHtml(html);
    if (fallback.ok) return { ...fallback, extractedAt: Date.now() };
  }
  if (!parsed.ok) {
    return { ok: false, links: [], error: notFoundMessage };
  }
  return { ...parsed, extractedAt: Date.now() };
}
