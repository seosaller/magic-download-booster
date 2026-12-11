import { isGenDownloadMediaUrl } from "./gendownload";
import type { GenFormat, GenVideo } from "./gendownload";

// Free, keyless Twitter/X mirror APIs used as independent providers
// before falling back to GenDownload. Both return direct
// video.twimg.com mp4 URLs for a tweet. Browser-safe: no server-only
// imports, so the same code runs in the browser and on the server.
const VX_TWITTER_API = "https://api.vxtwitter.com";
const FX_TWITTER_API = "https://api.fxtwitter.com";
const REQUEST_TIMEOUT_MS = 10_000;

const TWITTER_STATUS_PATTERN =
  /(?:twitter\.com|x\.com)\/([^/?#]+)\/status\/(\d+)/i;

export interface TwitterStatusRef {
  username: string;
  statusId: string;
}

export function parseTwitterStatusUrl(url: string): TwitterStatusRef | null {
  const match = url.match(TWITTER_STATUS_PATTERN);
  if (!match) return null;
  return { username: match[1], statusId: match[2] };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)
    : null;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function textValue(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function numberValue(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

// A media URL is usable only if it is a direct mp4 on a Twitter host.
// Anything else is rejected, so a mirror response can never smuggle
// in an arbitrary download URL.
function validVideoUrl(value: unknown): string | null {
  if (typeof value !== "string" || !value) return null;
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:") return null;
  if (!parsed.pathname.toLowerCase().includes(".mp4")) return null;
  if (!isGenDownloadMediaUrl(value)) return null;
  return value;
}

function labelForWidth(width: number): string {
  return width > 0 ? `${width}p` : "HD";
}

function buildVideo(
  title: string,
  author: string,
  thumbnail: string,
  formats: GenFormat[],
): GenVideo | null {
  const seen = new Set<string>();
  const deduped = formats.filter((format) => {
    if (!format.url || seen.has(format.url)) return false;
    seen.add(format.url);
    return true;
  });
  if (deduped.length === 0) return null;
  return { title, author, thumbnail, formats: deduped };
}

// vxTwitter: media_extended entries are one video variant each.
export function parseVxTwitter(body: unknown): GenVideo | null {
  const data = asRecord(body);
  if (!data) return null;
  const title = textValue(data.text) || "Twitter video";
  const author =
    textValue(data.user_screen_name) || textValue(data.user_name);
  let thumbnail = "";
  const formats: GenFormat[] = [];
  for (const media of asArray(data.media_extended)) {
    const item = asRecord(media);
    if (!item || item.type !== "video") continue;
    const url = validVideoUrl(item.url);
    if (!url) continue;
    const size = asRecord(item.size);
    const width = numberValue(size?.width);
    if (!thumbnail) thumbnail = textValue(item.thumbnail_url);
    formats.push({
      label: labelForWidth(width),
      ext: "mp4",
      size: 0,
      url,
    });
  }
  return buildVideo(title, author, thumbnail, formats);
}

// fxTwitter: each video lists its mp4 formats at several bitrates;
// keep only the highest-bitrate variant per resolution.
export function parseFxTwitter(body: unknown): GenVideo | null {
  const data = asRecord(body);
  if (!data) return null;
  const tweet = asRecord(data.tweet);
  if (!tweet) return null;
  const authorRecord = asRecord(tweet.author);
  const title = textValue(tweet.text) || "Twitter video";
  const author =
    textValue(authorRecord?.screen_name) || textValue(authorRecord?.name);
  const media = asRecord(tweet.media);
  let thumbnail = "";
  const formats: GenFormat[] = [];
  for (const video of asArray(media?.videos)) {
    const item = asRecord(video);
    if (!item) continue;
    const width = numberValue(item.width);
    const label = labelForWidth(width);
    if (!thumbnail) thumbnail = textValue(item.thumbnail_url);
    const best = new Map<string, { format: GenFormat; bitrate: number }>();
    const candidates = asArray(item.formats);
    if (candidates.length > 0) {
      for (const candidate of candidates) {
        const formatRecord = asRecord(candidate);
        if (!formatRecord || formatRecord.container !== "mp4") continue;
        const url = validVideoUrl(formatRecord.url);
        if (!url) continue;
        const bitrate = numberValue(formatRecord.bitrate);
        const existing = best.get(label);
        if (!existing || bitrate > existing.bitrate) {
          best.set(label, {
            format: { label, ext: "mp4", size: 0, url },
            bitrate,
          });
        }
      }
    } else {
      const url = validVideoUrl(item.url);
      if (url) {
        best.set(label, {
          format: { label, ext: "mp4", size: 0, url },
          bitrate: 0,
        });
      }
    }
    for (const { format } of best.values()) formats.push(format);
  }
  return buildVideo(title, author, thumbnail, formats);
}

async function fetchMirrorJson(
  base: string,
  ref: TwitterStatusRef,
): Promise<unknown | null> {
  try {
    const response = await fetch(
      `${base}/${ref.username}/status/${ref.statusId}`,
      {
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        headers: { Accept: "application/json" },
      },
    );
    if (!response.ok) return null;
    return (await response.json()) as unknown;
  } catch {
    return null;
  }
}

// Tries vxTwitter first, then fxTwitter. Throws only when neither
// mirror returns a usable video, so callers can fall back to
// GenDownload.
export async function resolveTwitterInBrowser(url: string): Promise<GenVideo> {
  const ref = parseTwitterStatusUrl(url);
  if (!ref) {
    throw new Error(
      "Could not extract this video. Please check the link and try again.",
    );
  }
  const vx = parseVxTwitter(await fetchMirrorJson(VX_TWITTER_API, ref));
  if (vx) return vx;
  const fx = parseFxTwitter(await fetchMirrorJson(FX_TWITTER_API, ref));
  if (fx) return fx;
  throw new Error(
    "Twitter video is unavailable from the mirror providers. Please try the server download or try again shortly.",
  );
}
