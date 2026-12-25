import type { GenVideo } from "./gendownload";
import { extractGenDownload } from "./gendownload.server";
import { resolveTwitterInBrowser } from "./twitter-vx";

const maxEntries = 100;
const ttlMs = 45_000;
const recent = new Map<string, { expires: number; video: GenVideo }>();
const pending = new Map<string, Promise<GenVideo>>();

// When the link points at a specific video of a multi-video post
// (.../status/<id>/video/<n>), keep only that video. GenDownload
// already returns just that video for such a link; the mirror APIs
// return every video of the tweet, so select it here for them.
function selectVideo(video: GenVideo, path: string): GenVideo {
  const match = /\/video\/(\d+)$/.exec(path);
  const raw = match?.[1];
  if (!raw) return video;
  const index = Number.parseInt(raw, 10) - 1;
  const selected = video.formats[index];
  if (!selected) return video;
  return { ...video, formats: [selected] };
}

async function fetchTwitterVideo(url: string, path: string): Promise<GenVideo> {
  // (a) vxTwitter, (b) fxTwitter: both free and keyless, both return
  // direct video.twimg.com mp4s. Only when neither mirror can serve
  // the tweet do we fall back to (c) the hardened GenDownload provider.
  try {
    return selectVideo(await resolveTwitterInBrowser(url), path);
  } catch {
    return extractGenDownload("https://x.com" + path);
  }
}

export async function getTwitterVideo(url: string) {
  const { pathname } = new URL(url);
  // Keep the selected video when the post contains multiple videos.
  const path = pathname.replace(/\/$/, "");
  const post = /\/status\/(\d+)(\/video\/\d+)?$/.exec(path);
  const postId = post?.[1];
  const key = postId ? postId + (post?.[2] ?? "") : path;
  const cached = recent.get(key);
  if (cached && cached.expires > Date.now()) return cached.video;
  recent.delete(key);

  const active = pending.get(key);
  if (active) return active;
  const request = fetchTwitterVideo(url, path).then((video) => {
    if (recent.size >= maxEntries) {
      const oldest = recent.keys().next().value;
      if (oldest !== undefined) recent.delete(oldest);
    }
    recent.set(key, { expires: Date.now() + ttlMs, video });
    return video;
  });
  if (pending.size >= maxEntries) return request;
  pending.set(key, request);
  try {
    return await request;
  } finally {
    pending.delete(key);
  }
}
