import { createServerFn } from "@tanstack/react-start";
import { facebookRequestSchema, isFacebookPageUrl } from "./facebook-link";
import { parseFacebookHtml, type FbResult } from "./facebook-html";

export type { FbResult };

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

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
      return { parsed: parseFacebookHtml(html), html };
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
