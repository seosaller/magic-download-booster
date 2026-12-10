import { normalizeGenVideo, isGenDownloadMediaUrl } from "./gendownload";

const EXTRACT_ENDPOINT = "https://gendownload.com/api/extract";
const TRANSIENT_STATUSES = new Set([408, 500, 502, 503, 504]);
const RETRY_DELAY_MS = 750;
const MAX_RETRY_WAIT_MS = 3_000;

function retryDelay(response: Response) {
  const retryAfter = response.headers.get("Retry-After");
  if (!retryAfter) return TRANSIENT_STATUSES.has(response.status) ? RETRY_DELAY_MS : null;

  const seconds = Number(retryAfter);
  const delay = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(retryAfter) - Date.now();
  if (!Number.isFinite(delay) || delay > MAX_RETRY_WAIT_MS) return null;
  return Math.max(RETRY_DELAY_MS, delay);
}

function requestExtraction(url: string, signal: AbortSignal) {
  return fetch(EXTRACT_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url }),
    signal,
  });
}

export async function extractGenDownload(url: string) {
  const deadline = AbortSignal.timeout(19_000);
  const firstResponse = await requestExtraction(url, AbortSignal.any([deadline, AbortSignal.timeout(11_000)])).catch(() => null);
  let response = firstResponse;
  if (!firstResponse || TRANSIENT_STATUSES.has(firstResponse.status) || firstResponse.status === 429) {
    const delay = firstResponse ? retryDelay(firstResponse) : RETRY_DELAY_MS;
    if (delay !== null) {
      await firstResponse?.body?.cancel().catch(() => {});
      await new Promise(resolve => setTimeout(resolve, delay));
      response = await requestExtraction(url, deadline).catch(() => null);
    }
  }

  if (!response || response.status === 429 || TRANSIENT_STATUSES.has(response.status)) {
    await response?.body?.cancel().catch(() => {});
    throw new Error("The video provider is temporarily busy. Please try again shortly.");
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    throw new Error("The video provider could not open this link. Check that the video is still public and try again.");
  }

  const body: unknown = await response.json().catch(() => null);
  if (!body || (typeof body === "object" && "error" in body)) {
    throw new Error("The video provider returned no result. Check that the video is public and try again.");
  }
  return normalizeGenVideo(body);
}

export async function pullGenMedia(target: string, range: string | null, referer = "https://gendownload.com/") {
  let url = target;
  for (let attempt = 0; attempt < 6; attempt++) {
    if (!isGenDownloadMediaUrl(url)) throw new Error("Unsupported media address.");
    const response = await fetch(url, { redirect: "manual", headers: { "User-Agent": "Mozilla/5.0", Referer: referer, ...(range ? { Range: range } : {}) }, signal: AbortSignal.timeout(60000) });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location) throw new Error("Missing media redirect.");
      await response.body?.cancel();
      url = new URL(location, url).href;
      continue;
    }
    return response;
  }
  throw new Error("Too many media redirects.");
}
