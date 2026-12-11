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

function retryDelayMs(response: Response, attempt: number): number | null {
  if (!RETRYABLE_STATUSES.has(response.status)) return null;
  const backoff = BACKOFF_MS[attempt] ?? BACKOFF_MS[BACKOFF_MS.length - 1];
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
        await sleep(BACKOFF_MS[attempt] ?? BACKOFF_MS[BACKOFF_MS.length - 1]);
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
