import { canonicalTikTokPost, hasNativeSinglePhotoVideo, isTikTokMediaUrl, tiktokLinkSchema, tiktokSlideshow, type TikTokSlideshow, type TikTokVideo } from "./tiktok";
import { z } from "zod";

const responseSchema = z.object({ code: z.number(), data: z.object({ id: z.string(), title: z.string().optional(), cover: z.string().optional(), play: z.string().optional(), wmplay: z.string().optional(), size: z.number().optional(), duration: z.unknown().optional(), wm_size: z.number().optional(), music: z.string().nullish(), images: z.array(z.string()).nullish(), play_count: z.unknown().optional(), comment_count: z.unknown().optional(), share_count: z.unknown().optional(), author: z.object({ nickname: z.string().optional(), unique_id: z.unknown().optional(), avatar: z.unknown().optional() }).optional() }).optional() });
type ResolvedVideo = { video: TikTokVideo; play: string; wmplay: string | undefined };
type ResolvedPost = ResolvedVideo | { slideshow: TikTokSlideshow };
const resolvedVideos = new Map<string, { expires: number; result: ResolvedPost }>();
const canonicalLinks = new Map<string, { expires: number; post: NonNullable<ReturnType<typeof canonicalTikTokPost>> }>();
function remember(id: string, result: ResolvedPost) {
  if (resolvedVideos.size >= 100) { const oldest = resolvedVideos.keys().next().value; if (oldest) resolvedVideos.delete(oldest); }
  resolvedVideos.set(id, { expires: Date.now() + 240_000, result });
  return result;
}

/** Resolve only validated official post/share URLs; never follow an arbitrary redirect. */
export async function resolveTikTokCanonical(value: string) {
  let url = tiktokLinkSchema.parse(value);
  const cached = canonicalLinks.get(url);
  if (cached && cached.expires > Date.now()) return cached.post;
  const original = url;
  for (let hop = 0; hop < 5; hop++) {
    const post = canonicalTikTokPost(url);
    if (post) {
      if (canonicalLinks.size >= 100) { const oldest = canonicalLinks.keys().next().value; if (oldest) canonicalLinks.delete(oldest); }
      canonicalLinks.set(original, { expires: Date.now() + 3_600_000, post });
      return post;
    }
    tiktokLinkSchema.parse(url);
    const response = await fetch(url, { redirect: "manual", headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(12_000) });
    const location = response.headers.get("location");
    await response.body?.cancel();
    if (response.status < 300 || response.status >= 400 || !location) break;
    url = new URL(location, url).href;
    if (!tiktokLinkSchema.safeParse(url).success) throw new Error("TikTok returned an unsupported share redirect. Copy the full public post link from TikTok.");
  }
  throw new Error("This TikTok share link could not be opened. Copy the full public post link from TikTok and try again.");
}

export function tikwmRetryDelay(response: Response, attempt: number) {
  const header = response.headers.get("Retry-After");
  if (!header) return 1100 * (attempt + 1);
  const seconds = Number(header);
  const delay = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(header) - Date.now();
  // Do not retry early if the provider asks for a long wait; move to another provider instead.
  return Number.isFinite(delay) && delay <= 5000 ? Math.max(0, delay) : null;
}

export async function getTikTokVideo(url: string) {
  const result = await getTikTokPost(url);
  if ("slideshow" in result) throw new Error("This TikTok post is a slideshow.");
  return result;
}
export async function getTikTokPost(url: string): Promise<ResolvedPost> {
  const post = await resolveTikTokCanonical(url);
  const cached = resolvedVideos.get(post.id);
  if (cached && cached.expires > Date.now()) return cached.result;
  try { return await getTikwmVideo(post.url); } catch { /* Immediately switch on a limit, without more shared-IP calls. */ }
  try {
    const { extractGenDownload } = await import("./gendownload.server");
    const extracted = await extractGenDownload(post.url);
    const format = extracted.formats.find(format => format.ext === "mp4");
    if (post.kind === "video" && format) {
      return remember(post.id, { video: { id: post.id, title: extracted.title, author: extracted.author, cover: extracted.thumbnail, size: format.size, watermarkSize: 0, watermark: false, source: format.url }, play: format.url, wmplay: undefined });
    }
  } catch { /* The independent public-post resolver is still available. */ }
  try { return remember(post.id, await getPublicTikTokPost(post.url, post.id)); } catch { /* Report only after all resolvers have run. */ }
  throw new Error("Tikwm, GenDownload and TikTok's public post could not provide downloadable media. Check that the post is public and still available, or try again shortly.");
}

export async function getTikwmVideo(url: string): Promise<ResolvedPost> {
  const post = await resolveTikTokCanonical(url);
  const cached = resolvedVideos.get(post.id);
  if (cached && cached.expires > Date.now()) return cached.result;
  for (let attempt = 0; attempt < 3; attempt++) {
    const response = await fetch("https://www.tikwm.com/api/", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ url: post.url }), signal: AbortSignal.timeout(12_000) });
    if (response.status === 429) {
      await response.body?.cancel();
      throw new Error("Tikwm rate limit reached.");
    }
    if (response.status >= 500 && response.status <= 599) {
      const delay = tikwmRetryDelay(response, attempt);
      await response.body?.cancel();
      if (attempt === 2 || delay === null) throw new Error("Tikwm is temporarily unavailable.");
      await new Promise(resolve => setTimeout(resolve, delay));
      continue;
    }
    if (!response.ok) { await response.body?.cancel(); throw new Error("Tikwm could not retrieve this post."); }
    const body: unknown = await response.json();
    if (typeof body === "object" && body !== null && "msg" in body && /limit/i.test(String(body.msg))) throw new Error("Tikwm rate limit reached.");
    const parsed = responseSchema.safeParse(body);
    if (!parsed.success || parsed.data.code !== 0 || !parsed.data.data || parsed.data.data.id !== post.id) throw new Error("This public TikTok post could not be retrieved.");
    const data = parsed.data.data;
    const nativePhotoVideo = hasNativeSinglePhotoVideo(data);
    if (data.images?.length && !nativePhotoVideo) {
      const slideshow = tiktokSlideshow(data);
      if (!slideshow) throw new Error("The slideshow photos could not be retrieved.");
      return remember(post.id, { slideshow });
    }
    if ((post.kind === "photo" && !nativePhotoVideo) || !data.play || !isTikTokMediaUrl(data.play)) throw new Error("No downloadable media was found for this public TikTok post.");
    const video: TikTokVideo = { id: post.id, title: data.title || "TikTok video", author: data.author?.nickname || "", cover: data.cover && isTikTokMediaUrl(data.cover) ? data.cover : "", size: data.size || 0, watermarkSize: data.wm_size || 0, watermark: Boolean(data.wmplay && isTikTokMediaUrl(data.wmplay)), source: data.play };
    return remember(post.id, { video, play: data.play, wmplay: data.wmplay && isTikTokMediaUrl(data.wmplay) ? data.wmplay : undefined });
  }
  throw new Error("Tikwm is temporarily unavailable.");
}

const publicItemSchema = z.object({
  id: z.string(), desc: z.string().optional(), privateItem: z.boolean().optional(),
  author: z.object({ nickname: z.string().optional() }).optional(),
  video: z.object({ playAddr: z.string().optional(), downloadAddr: z.string().optional(), cover: z.string().optional(), size: z.number().optional() }).optional(),
  imagePost: z.object({ images: z.array(z.object({ imageURL: z.object({ urlList: z.array(z.string()) }) })) }).optional(),
  music: z.object({ playUrl: z.string().optional() }).optional(),
});
export function parsePublicTikTokPost(html: string, id: string): ResolvedPost {
  const universal = /<script[^>]*id=["']__UNIVERSAL_DATA_FOR_REHYDRATION__["'][^>]*>([\s\S]*?)<\/script>/.exec(html)?.[1];
  const sigi = /<script[^>]*id=["']SIGI_STATE["'][^>]*>([\s\S]*?)<\/script>/.exec(html)?.[1];
  let raw: unknown;
  if (universal) {
    const state = JSON.parse(universal);
    raw = state?.['__DEFAULT_SCOPE__']?.['webapp.video-detail']?.itemInfo?.itemStruct;
  }
  if (!raw && sigi) raw = JSON.parse(sigi)?.ItemModule?.[id];
  const item = publicItemSchema.parse(raw);
  if (item.id !== id || item.privateItem) throw new Error("The public post is unavailable.");
  if (item.imagePost?.images.length) {
    const slideshow = tiktokSlideshow({ id, title: item.desc, author: item.author, images: item.imagePost.images.map(image => image.imageURL.urlList.find(isTikTokMediaUrl)), music: item.music?.playUrl });
    if (slideshow) return { slideshow };
  }
  const play = [item.video?.playAddr, item.video?.downloadAddr].find((url): url is string => Boolean(url && isTikTokMediaUrl(url)));
  if (!play) throw new Error("The public post contains no supported media.");
  return { video: { id, title: item.desc || "TikTok video", author: item.author?.nickname || "", cover: item.video?.cover && isTikTokMediaUrl(item.video.cover) ? item.video.cover : "", size: item.video?.size || 0, watermarkSize: 0, watermark: false, source: play }, play, wmplay: undefined };
}
async function getPublicTikTokPost(url: string, id: string) {
  const response = await fetch(url, { redirect: "manual", headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(12_000) });
  if (!response.ok || !response.body) { await response.body?.cancel(); throw new Error("TikTok's public post is unavailable."); }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let html = "";
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > 2_000_000) throw new Error("TikTok's public post is too large.");
      html += decoder.decode(chunk.value, { stream: true });
    }
    html += decoder.decode();
  } finally { await reader.cancel(); }
  return parsePublicTikTokPost(html, id);
}
export async function pullTikTokMedia(target: string, range: string | null, tiktokOnly = false) {
  let url = target;
  for (let redirects = 0; redirects < 5; redirects++) {
    const { isGenDownloadMediaUrl } = await import("./gendownload");
    if (!isTikTokMediaUrl(url) && (tiktokOnly || !isGenDownloadMediaUrl(url))) return undefined;
    const response = await fetch(url, { redirect: "manual", headers: { "User-Agent": "Mozilla/5.0", Referer: "https://www.tiktok.com/", ...(range ? { Range: range } : {}) }, signal: AbortSignal.timeout(25000) });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location) return undefined;
      url = new URL(location, url).href;
      continue;
    }
    return response;
  }
  return undefined;
}
