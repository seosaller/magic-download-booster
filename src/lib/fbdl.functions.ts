import { createServerFn } from "@tanstack/react-start";
import type { FullHdSource } from "./full-hd";
import { facebookStreams, type NativeSource } from "./facebook-streams";
import { facebookRequestSchema, isFacebookPageUrl } from "./facebook-link";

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

function unescapeJson(s: string) {
  return s
    .replace(/\\u([0-9a-fA-F]{4})/g, (_m, h) =>
      String.fromCharCode(parseInt(h, 16)),
    )
    .replace(/\\\//g, "/")
    .replace(/\\"/g, '"')
    .replace(/\\n/g, "\n")
    .replace(/\\t/g, "\t")
    .replace(/\\\\/g, "\\");
}

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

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

async function fetchHtml(url: string, mobile: boolean, signal: AbortSignal, redirects = 0): Promise<string> {
  if (!isFacebookPageUrl(new URL(url)) || redirects > 5) throw new Error("Unsupported Facebook redirect.");
  const res = await fetch(url, {
    headers: {
      "user-agent": mobile
        ? "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1"
        : UA,
      "accept-language": "en-US,en;q=0.9",
      accept:
        "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
      "sec-fetch-mode": "navigate",
      "sec-fetch-site": "none",
      "upgrade-insecure-requests": "1",
    },
    redirect: "manual",
    signal,
  });
  if (res.status >= 300 && res.status < 400) {
    const location = res.headers.get("location");
    if (!location) throw new Error("Missing Facebook redirect.");
    await res.body?.cancel();
    return fetchHtml(new URL(location, url).href, mobile, signal, redirects + 1);
  }
  return await res.text();
}

function parse(html: string): FbResult {
  const hd = firstMatch(html, [
    /"browser_native_hd_url":"([^"]+)"/,
    /"playable_url_quality_hd":"([^"]+)"/,
    /hd_src_no_ratelimit:"([^"]+)"/,
    /hd_src:"([^"]+)"/,
    /"hd_src":"([^"]+)"/,
  ]);
  const sd = firstMatch(html, [
    /"browser_native_sd_url":"([^"]+)"/,
    /"playable_url":"([^"]+)"/,
    /sd_src_no_ratelimit:"([^"]+)"/,
    /sd_src:"([^"]+)"/,
    /"sd_src":"([^"]+)"/,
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

/** Reels, share and watch links all carry a numeric video id somewhere. */
function videoId(url: string, html?: string): string | undefined {
  const fromUrl =
    url.match(/\/reel\/(\d{6,})/)?.[1] ??
    url.match(/\/videos\/(?:[^/]+\/)?(\d{6,})/)?.[1] ??
    url.match(/[?&]v=(\d{6,})/)?.[1];
  if (fromUrl) return fromUrl;
  if (!html) return undefined;
  return (
    html.match(/"video_id"\s*:\s*"(\d{6,})"/)?.[1] ??
    html.match(/<meta[^>]+property="og:url"[^>]+content="[^"]*?(\d{8,})/)?.[1] ??
    html.match(/\/reel\/(\d{6,})/)?.[1]
  );
}

/** Extra page variants that usually expose the DASH streams for reels. */
function renderVariants(id: string) {
  return [
    { url: `https://www.facebook.com/watch/?v=${id}`, mobile: false },
    { url: `https://www.facebook.com/video.php?v=${id}`, mobile: false },
    { url: `https://m.facebook.com/watch/?v=${id}`, mobile: true },
  ];
}

type Variant = { url: string; mobile: boolean };
type VariantResult = { parsed: FbResult; html: string };

function uniqueVariants(variants: (Variant | undefined)[]) {
  const seen = new Set<string>();
  return variants.filter((variant): variant is Variant => {
    if (!variant) return false;
    const key = `${variant.mobile}:${variant.url}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export const fetchFbVideo = createServerFn({ method: "POST" })
  .inputValidator((input: { url: string }) => facebookRequestSchema.parse(input))
  .handler(async ({ data }): Promise<FbResult> => {
    const id = videoId(data.url);
    const original = { url: data.url, mobile: false };
    const mobile = { url: data.url.replace("www.facebook.com", "m.facebook.com"), mobile: true };
    const watch = id ? renderVariants(id)[0] : undefined;
    const variants = uniqueVariants([original, watch, mobile, { url: data.url, mobile: true }, ...(id ? renderVariants(id) : [])]);
    const attempted = new Set<string>();
    const deadline = AbortSignal.timeout(10_000);
    async function attempt(variant: Variant, signal: AbortSignal): Promise<VariantResult> {
      attempted.add(`${variant.mobile}:${variant.url}`);
      const html = await fetchHtml(variant.url, variant.mobile, signal);
      return { parsed: parse(html), html };
    }
    async function batch(batchVariants: (Variant | undefined)[], signal = deadline) {
      const selected = uniqueVariants(batchVariants).filter(variant => !attempted.has(`${variant.mobile}:${variant.url}`));
      const settled = await Promise.allSettled(selected.map(variant => attempt(variant, signal)));
      return settled.flatMap(item => item.status === "fulfilled" ? [item.value] : []);
    }

    // The original page and its watch representation are independent lookups.
    // Racing them avoids making Reels wait for a serial mobile/watch fallback chain.
    let completed = await batch([original, watch ?? mobile], AbortSignal.any([deadline, AbortSignal.timeout(5_000)]));
    let successes = completed.filter(item => item.parsed.ok);
    const discoveredId = id ?? completed.map(item => videoId(data.url, item.html)).find(Boolean);
    if (successes.length && !successes.some(item => item.parsed.render)) {
      completed = completed.concat(await batch([mobile, discoveredId ? renderVariants(discoveredId)[0] : undefined], AbortSignal.any([deadline, AbortSignal.timeout(2_000)])));
      successes = completed.filter(item => item.parsed.ok);
    }
    if (!successes.length) {
      completed = completed.concat(await batch(variants));
      successes = completed.filter(item => item.parsed.ok);
    }
    if (successes.length) {
      const primary = successes[0]!.parsed;
      const richest = [...successes].sort((a, b) => {
        const score = (item: VariantResult) => (item.parsed.sources?.length ?? 0) * 10 + (item.parsed.render ? 3 : 0) + (item.parsed.fullHd ? 2 : 0) + item.parsed.links.length;
        return score(b) - score(a);
      })[0]!.parsed;
      return {
        ...primary,
        thumbnail: primary.thumbnail ?? richest.thumbnail,
        links: primary.links.length ? primary.links : richest.links,
        render: richest.render ?? primary.render,
        sources: richest.sources?.length ? richest.sources : primary.sources,
        audio: richest.audio ?? primary.audio,
        fullHd: richest.fullHd ?? primary.fullHd,
        originalUrl: data.url,
        extractedAt: Date.now(),
      };
    }

    try {
      const { extractGenDownload } = await import("./gendownload.server");
      const alternative = await extractGenDownload(data.url);
      return { ok: true, originalUrl: data.url, extractedAt: Date.now(), title: alternative.title, thumbnail: alternative.thumbnail, audio: alternative.audioFormats?.[0]?.url, links: alternative.formats.filter(format => format.ext === "mp4").map(format => ({ quality: format.label, url: format.url, size: format.size || undefined })) };
    } catch {
      return { ok: false, links: [], error: "Unable to retrieve the video. Check that it is public and still available, then try again." };
    }
  });
