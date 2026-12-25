import { normalizeGenVideo, isGenDownloadMediaUrl } from "./gendownload";
import type { GenVideo } from "./gendownload";

export type { GenVideo, GenFormat, GenResponse } from "./gendownload";

const EXTRACT_ENDPOINT = "https://gendownload.com/api/extract";

// Only these HTTP statuses are worth retrying: rate limiting and
// transient server errors. Any other status (for example 400 or 404)
// is a permanent failure for this URL and is not retried.
const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504]);
const MAX_ATTEMPTS = 3;
// Per-attempt timeout: every attempt gets its own 10s deadline, so one
// slow attempt cannot consume the whole retry budget.
const ATTEMPT_TIMEOUT_MS = 10_000;
// Exponential backoff between attempts: 1s before the 2nd attempt,
// 2s before the 3rd. A Retry-After header can extend a wait, but
// never beyond MAX_RETRY_AFTER_MS.
const BACKOFF_MS = [1_000, 2_000];
const MAX_RETRY_AFTER_MS = 10_000;
// Successful results are cached briefly so simultaneous users asking
// for the same URL share one provider call instead of hammering the
// provider into a 429.
const RESULT_CACHE_TTL_MS = 45_000;

const resultCache = new Map<string, { expiresAt: number; value: GenVideo }>();
const pendingRequests = new Map<string, Promise<GenVideo>>();

function sleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

function backoffFor(attempt: number): number {
  return BACKOFF_MS[attempt] ?? BACKOFF_MS[BACKOFF_MS.length - 1] ?? 2_000;
}

function retryDelayMs(response: Response, attempt: number): number | null {
  if (!RETRYABLE_STATUSES.has(response.status)) return null;
  const backoff = backoffFor(attempt);
  const retryAfter = response.headers.get("Retry-After");
  if (!retryAfter) return backoff;
  const seconds = Number(retryAfter);
  const headerDelay = Number.isFinite(seconds)
    ? seconds * 1_000
    : Date.parse(retryAfter) - Date.now();
  if (!Number.isFinite(headerDelay) || headerDelay <= 0) return backoff;
  return Math.max(backoff, Math.min(headerDelay, MAX_RETRY_AFTER_MS));
}

function requestExtraction(url: string, signal: AbortSignal) {
  return fetch(EXTRACT_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url }),
    signal,
  });
}

async function fetchExtraction(url: string): Promise<GenVideo> {
  let lastStatus: number | null = null;
  let lastError: Error | null = null;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    try {
      const response = await requestExtraction(
        url,
        AbortSignal.timeout(ATTEMPT_TIMEOUT_MS),
      );
      if (!response.ok) {
        lastStatus = response.status;
        const delay = retryDelayMs(response, attempt);
        if (delay !== null && attempt < MAX_ATTEMPTS - 1) {
          await response.body?.cancel().catch(() => {});
          await sleep(delay);
          continue;
        }
        break;
      }
      const data = await response.json();
      if (data?.success === false) {
        throw new Error(
          typeof data.error === "string" && data.error.trim()
            ? data.error
            : "Could not extract this video. Please check the link and try again.",
        );
      }
      const video = normalizeGenVideo(data);
      if (!video) {
        throw new Error(
          "Could not extract this video. Please check the link and try again.",
        );
      }
      return video;
    } catch (error) {
      if (
        error instanceof Error &&
        error.message.startsWith("Could not extract")
      ) {
        throw error;
      }
      lastError = error instanceof Error ? error : new Error(String(error));
      // A timeout or other network failure is transient: retry it like
      // a 5xx, with the same exponential backoff.
      if (attempt < MAX_ATTEMPTS - 1) {
        await sleep(backoffFor(attempt));
        continue;
      }
      break;
    }
  }
  // All attempts are exhausted: only now report the provider as busy.
  if (
    lastError &&
    (lastError.name === "TimeoutError" || lastError.name === "AbortError")
  ) {
    throw new Error(
      "The video provider took too long to respond. Please try again.",
    );
  }
  if (lastStatus !== null && RETRYABLE_STATUSES.has(lastStatus)) {
    throw new Error(
      "The video provider is temporarily busy. Please try again shortly.",
    );
  }
  if (lastError) {
    throw new Error(
      "The video provider is temporarily busy. Please try again shortly.",
    );
  }
  throw new Error(
    "Could not extract this video. Please check the link and try again.",
  );
}

export async function extractGenDownload(url: string): Promise<GenVideo> {
  const cached = resultCache.get(url);
  if (cached) {
    if (cached.expiresAt > Date.now()) return cached.value;
    resultCache.delete(url);
  }
  const pending = pendingRequests.get(url);
  if (pending) return pending;
  const request = fetchExtraction(url)
    .then((video) => {
      resultCache.set(url, {
        expiresAt: Date.now() + RESULT_CACHE_TTL_MS,
        value: video,
      });
      return video;
    })
    .finally(() => {
      if (pendingRequests.get(url) === request) {
        pendingRequests.delete(url);
      }
    });
  pendingRequests.set(url, request);
  return request;
}

// Full browser User-Agent: Twitter's CDN rejects the bare "Mozilla/5.0"
// string the old proxy sent.
const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

function isTwitterMediaHostname(hostname: string): boolean {
  return (
    hostname === "video.twimg.com" ||
    hostname.endsWith(".video.twimg.com") ||
    hostname === "pbs.twimg.com" ||
    hostname.endsWith(".pbs.twimg.com")
  );
}

function mediaRequestHeaders(
  url: string,
  range: string | null,
  fallbackReferer: string,
): Record<string, string> {
  let referer = fallbackReferer;
  try {
    if (isTwitterMediaHostname(new URL(url).hostname)) referer = "https://x.com/";
  } catch {
    // Keep the fallback referer for unparseable URLs; the allowlist
    // check in pullGenMedia rejects them before any request is made.
  }
  const headers: Record<string, string> = {
    "User-Agent": BROWSER_USER_AGENT,
    Referer: referer,
    Accept: "video/*,image/*,*/*;q=0.8",
  };
  if (range) headers["Range"] = range;
  return headers;
}

// Restored: commit 08fc7bd deleted this function while the
// social-download route still imports it, so every media download
// threw and the route returned a tiny JSON error file instead of
// video bytes. It is also hardened for Twitter media:
// video.twimg.com / pbs.twimg.com are fetched with Referer
// https://x.com/ (not gendownload.com) and a full browser User-Agent,
// the browser Range header is NOT forwarded on the first attempt
// (Twitter's CDN rejects Range + foreign-Referer combinations and
// returns empty responses), and the upstream response is verified
// (ok, video/image content-type, content-length > 0 when present)
// before it is returned, so an empty upstream can never be streamed
// to the user as a 0-byte file.
export async function pullGenMedia(
  target: string,
  range: string | null,
  referer = "https://gendownload.com/",
) {
  let url = target;
  for (let attempt = 0; attempt < 6; attempt++) {
    if (!isGenDownloadMediaUrl(url)) throw new Error("Unsupported media address.");
    const response = await fetch(url, {
      redirect: "manual",
      headers: mediaRequestHeaders(url, null, referer),
      signal: AbortSignal.timeout(60000),
    });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location) throw new Error("Missing media redirect.");
      await response.body?.cancel();
      url = new URL(location, url).href;
      continue;
    }
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error(`Media download failed (HTTP ${response.status}).`);
    }
    const contentType = response.headers.get("content-type") || "";
    if (
      contentType &&
      !/^(video|image|application\/octet-stream)/i.test(contentType)
    ) {
      await response.body?.cancel();
      throw new Error("Media download returned an unexpected format.");
    }
    const contentLength = response.headers.get("content-length");
    if (contentLength !== null && Number(contentLength) <= 0) {
      await response.body?.cancel();
      throw new Error("Media download returned no data.");
    }
    // The first fetch succeeded and the media is verified. Only now,
    // if the browser asked for a byte range, re-fetch with Range so a
    // resumed or seeking client gets a proper 206; if that ranged
    // fetch is not usable, fall through to the verified full response.
    if (range) {
      const ranged = await fetch(url, {
        redirect: "manual",
        headers: mediaRequestHeaders(url, range, referer),
        signal: AbortSignal.timeout(60000),
      }).catch(() => null);
      if (ranged && (ranged.status === 206 || ranged.status === 200)) {
        const rangedLength = ranged.headers.get("content-length");
        if (rangedLength === null || Number(rangedLength) > 0) {
          await response.body?.cancel();
          return ranged;
        }
        await ranged.body?.cancel();
      } else if (ranged) {
        await ranged.body?.cancel();
      }
    }
    return response;
  }
  throw new Error("Too many media redirects.");
}
