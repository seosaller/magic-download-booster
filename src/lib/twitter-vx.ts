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
  const username = match?.[1];
  const statusId = match?.[2];
  if (!username || !statusId) return null;
  return { username, statusId };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)
    : null;
}

// Provider payloads are untyped JSON, so every read goes through this
// helper: it keeps index-signature access explicit and returns unknown
// for anything the payload does not actually carry.
function field(record: Record<string, unknown>, key: string): unknown {
  return record[key];
}

function readString(record: Record<string, unknown> | null, key: string): string {
  return record ? textValue(field(record, key)) : "";
}

function readNumber(record: Record<string, unknown> | null, key: string): number {
  return record ? numberValue(field(record, key)) : 0;
}

function readArray(record: Record<string, unknown> | null, key: string): unknown[] {
  return record ? asArray(field(record, key)) : [];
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

function validVideoUrl(value: unknown): string | null {
  if (typeof value !== "string" || !value) return null;
  if (isGenDownloadMediaUrl(value)) return value;
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return null;
  }
  if (
    parsed.hostname !== "video.twimg.com" &&
    !parsed.hostname.endsWith(".video.twimg.com")
  ) {
    return null;
  }
  return value;
}

function labelForWidth(width: number): string {
  return `${Math.round(width)}p`;
}

function buildVideo(
  title: string,
  author: string,
  thumbnail: string,
  formats: GenFormat[],
): GenVideo | null {
  const sorted = [...formats].sort(
    (a, b) => Number.parseInt(b.label, 10) - Number.parseInt(a.label, 10),
  );
  if (!sorted.length) return null;
  return { title, author, thumbnail, formats: sorted };
}

// vxtwitter lists media as a flat array (`media_extended: [...]`); some
// responses wrap the same items under `media_extended.videos`. Accept
// both so a real tweet's single video is never dropped.
function vxMediaItems(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  const record = asRecord(value);
  return record ? asArray(field(record, "videos")) : [];
}

export function parseVxTwitter(body: unknown): GenVideo | null {
  const data = asRecord(body);
  if (!data) return null;
  const title = readString(data, "text") || "Twitter video";
  const author =
    readString(data, "author_name") || readString(data, "user_screen_name");
  const items = vxMediaItems(field(data, "media_extended"));
  const thumbnail = readString(asRecord(items[0]), "thumbnail_url");
  const formats: GenFormat[] = [];
  for (const video of items) {
    const item = asRecord(video);
    if (!item) continue;
    const url = validVideoUrl(field(item, "url"));
    if (!url) continue;
    const size = asRecord(field(item, "size"));
    const label = labelForWidth(readNumber(size, "width"));
    formats.push({ label, ext: "mp4", size: 0, url });
  }
  return buildVideo(title, author, thumbnail, formats);
}

// fxTwitter: each video lists its mp4 formats at several bitrates, and
// the mp4 URL itself carries the variant size (.../vid/avc1/<W>x<H>/...).
// Derive the resolution from that URL when present so one video can
// yield 720p + 480p + 320p, and keep only the highest-bitrate variant
// per resolution. m3u8 formats (container "m3u8") are never mp4 and
// are excluded, as are any non-twimg URLs (see validVideoUrl).
export function parseFxTwitter(body: unknown): GenVideo | null {
  const data = asRecord(body);
  if (!data) return null;
  const tweet = asRecord(field(data, "tweet"));
  if (!tweet) return null;
  const authorRecord = asRecord(field(tweet, "author"));
  const title = readString(tweet, "text") || "Twitter video";
  const author =
    readString(authorRecord, "name") || readString(authorRecord, "screen_name");
  const media = asRecord(field(tweet, "media"));
  let thumbnail = "";
  const best = new Map<string, { format: GenFormat; bitrate: number }>();
  for (const video of readArray(media, "videos")) {
    const item = asRecord(video);
    if (!item) continue;
    if (!thumbnail) thumbnail = readString(item, "thumbnail_url");
    const fallbackWidth = readNumber(item, "width");
    const formats = readArray(item, "formats");
    for (const candidate of formats) {
      const formatRecord = asRecord(candidate);
      if (!formatRecord || field(formatRecord, "container") !== "mp4") continue;
      const ext = field(formatRecord, "ext");
      if (typeof ext === "string" && ext !== "mp4") continue;
      const url = validVideoUrl(field(formatRecord, "url"));
      if (!url) continue;
      const dims = url.match(/\/(\d+)x(\d+)\//);
      const width = dims?.[1] ? Number(dims[1]) : fallbackWidth;
      const label = labelForWidth(width);
      const bitrate = readNumber(formatRecord, "bitrate");
      const existing = best.get(label);
      if (!existing || bitrate > existing.bitrate) {
        best.set(label, {
          format: { label, ext: "mp4", size: 0, url },
          bitrate,
        });
      }
    }
    // fx videos without a formats list expose a single direct url.
    if (formats.length === 0) {
      const url = validVideoUrl(field(item, "url"));
      if (url) {
        const label = labelForWidth(fallbackWidth);
        if (!best.has(label)) {
          best.set(label, {
            format: { label, ext: "mp4", size: 0, url },
            bitrate: 0,
          });
        }
      }
    }
  }
  const formats = [...best.values()].map(({ format }) => format);
  return buildVideo(title, author, thumbnail, formats);
}

async function fetchMirrorJson(
  baseUrl: string,
  ref: TwitterStatusRef,
): Promise<unknown | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(
      `${baseUrl}/${ref.username}/status/${ref.statusId}`,
      { signal: controller.signal, headers: { Accept: "application/json" } },
    );
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// The merged result must be EXACTLY the fx format list when fx
// succeeds: for this tweet that is 720p + 480p + 320p, in that order,
// with the same labels ("720p", "480p", "320p") and the same mp4
// download behaviour as the old GenDownload result. A naive union of
// vx + fx could add extra resolutions or change the order, so fx's
// formats are used as-is and vx's formats are only the fallback when
// fx fails or returns no usable format.
function pickTwitterFormats(
  vx: GenVideo | null,
  fx: GenVideo | null,
): GenFormat[] {
  const formats = fx?.formats.length ? fx.formats : (vx?.formats ?? []);
  return [...formats].sort(
    (a, b) => Number.parseInt(b.label, 10) - Number.parseInt(a.label, 10),
  );
}

// Fetch BOTH mirrors in parallel (10s timeout each, via
// Promise.allSettled). The result uses fx's formats when fx succeeds
// (exactly 720p + 480p + 320p for this tweet) and vx's single format
// only when fx fails; vx metadata is preferred, fx metadata is the
// fallback. Throws when BOTH mirrors fail (or return no usable
// video): both callers treat that as "no mirror result" and fall back
// to GenDownload — media-resolver catches it and calls the server, and
// getTwitterVideo() catches it to null before its GenDownload step.
// (Returning null here would break the browser path: media-resolver
// returns [local] without a null check, so a null would reach the UI.)
export async function resolveTwitterInBrowser(url: string): Promise<GenVideo> {
  const ref = parseTwitterStatusUrl(url);
  if (!ref) {
    throw new Error(
      "Could not extract this video. Please check the link and try again.",
    );
  }
  const [vxResult, fxResult] = await Promise.allSettled([
    fetchMirrorJson(VX_TWITTER_API, ref).then(parseVxTwitter),
    fetchMirrorJson(FX_TWITTER_API, ref).then(parseFxTwitter),
  ]);
  const vx = vxResult.status === "fulfilled" ? vxResult.value : null;
  const fx = fxResult.status === "fulfilled" ? fxResult.value : null;
  const formats = pickTwitterFormats(vx, fx);
  const base = vx ?? fx;
  if (!base || formats.length === 0) {
    throw new Error(
      "Could not extract this video. Please check the link and try again.",
    );
  }
  return {
    title: base.title,
    author: base.author,
    thumbnail: base.thumbnail,
    formats,
  };
}
