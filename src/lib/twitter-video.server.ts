import type { GenVideo } from "./gendownload";
import { extractGenDownload } from "./gendownload.server";

const maxEntries = 100;
const ttlMs = 45_000;
const recent = new Map<string, { expires: number; video: GenVideo }>();
const pending = new Map<string, Promise<GenVideo>>();

export async function getTwitterVideo(url: string) {
  const { pathname } = new URL(url);
  // Keep the selected video when the post contains multiple videos.
  const path = pathname.replace(/\/$/, "");
  const post = /\/status\/(\d+)(\/video\/\d+)?$/.exec(path);
  const key = post ? post[1] + (post[2] ?? "") : path;
  const cached = recent.get(key);
  if (cached && cached.expires > Date.now()) return cached.video;
  recent.delete(key);

  const active = pending.get(key);
  if (active) return active;
  const request = extractGenDownload("https://x.com" + path).then(video => {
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
