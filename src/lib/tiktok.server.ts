import { isTikTokMediaUrl, tiktokLinkSchema, tiktokSlideshow, type TikTokSlideshow, type TikTokVideo } from "./tiktok";
import { z } from "zod";

const responseSchema = z.object({ code: z.number(), data: z.object({ id: z.string(), title: z.string().optional(), cover: z.string().optional(), play: z.string().optional(), wmplay: z.string().optional(), size: z.number().optional(), wm_size: z.number().optional(), music: z.string().nullish(), images: z.array(z.string()).nullish(), play_count: z.unknown().optional(), comment_count: z.unknown().optional(), share_count: z.unknown().optional(), author: z.object({ nickname: z.string().optional(), unique_id: z.unknown().optional(), avatar: z.unknown().optional() }).optional() }).optional() });
type ResolvedVideo = { video: TikTokVideo; play: string; wmplay: string | undefined };
type ResolvedPost = ResolvedVideo | { slideshow: TikTokSlideshow };
const resolvedVideos = new Map<string, { expires: number; result: ResolvedPost }>();
export async function getTikTokVideo(url: string) {
  const result = await getTikTokPost(url);
  if ("slideshow" in result) throw new Error("This TikTok post is a slideshow.");
  return result;
}
export async function getTikTokPost(url: string): Promise<ResolvedPost> {
  url = tiktokLinkSchema.parse(url);
  try { return await getTikwmVideo(url); }
  catch (originalError) {
    try {
      const { extractGenDownload } = await import("./gendownload.server");
      const extracted = await extractGenDownload(url);
      const format = extracted.formats.find(format => format.ext === "mp4");
      const id = /\/video\/(\d+)/.exec(url)?.[1];
      if (!format || !id) throw originalError;
      const result = { video: { id, title: extracted.title, author: extracted.author, cover: extracted.thumbnail, size: format.size, watermarkSize: 0, watermark: false, source: format.url }, play: format.url, wmplay: undefined };
      resolvedVideos.set(id, { expires: Date.now() + 240_000, result });
      return result;
    } catch { throw originalError; }
  }
}
export async function getTikwmVideo(url: string): Promise<ResolvedPost> {
  const id = /\/(?:video|photo)\/(\d+)/.exec(url)?.[1];
  const cached = resolvedVideos.get(id || url);
  if (cached && cached.expires > Date.now()) return cached.result;
  let parsed: z.SafeParseReturnType<unknown, z.infer<typeof responseSchema>> | undefined;
  let limited = false;
  const deadline = AbortSignal.timeout(10_000);
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await new Promise(resolve => setTimeout(resolve, 1100 * attempt));
    const response = await fetch("https://www.tikwm.com/api/", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ url }), signal: deadline });
    limited = response.status === 429;
    if (limited) {
      await response.body?.cancel();
      continue;
    }
    if (!response.ok) throw new Error("The TikTok download service is temporarily unavailable. Please try again.");
    const body: unknown = await response.json();
    parsed = responseSchema.safeParse(body);
    limited = typeof body === "object" && body !== null && /limit/i.test(String((body as { msg?: unknown }).msg ?? ""));
    if (!limited) break;
  }
  if (!parsed || limited) throw new Error("TikTok downloads are busy. Please wait a moment and try again.");
  if (!parsed.success || parsed.data.code !== 0 || !parsed.data.data) throw new Error("This video could not be retrieved. Check that it is public and still available on TikTok.");
  const data = parsed.data.data;
  if (data.images?.length) {
    const slideshow = tiktokSlideshow(data);
    if (!slideshow) throw new Error("The slideshow photos could not be retrieved.");
    return { slideshow };
  }
  if (/\/photo\/\d+/.test(new URL(url).pathname) || !data.play || !isTikTokMediaUrl(data.play)) throw new Error("No downloadable media was found for this public TikTok post.");
  const video: TikTokVideo = { id: data.id, title: data.title || "TikTok video", author: data.author?.nickname || "", cover: data.cover && isTikTokMediaUrl(data.cover) ? data.cover : "", size: data.size || 0, watermarkSize: data.wm_size || 0, watermark: Boolean(data.wmplay && isTikTokMediaUrl(data.wmplay)), source: data.play };
  const result = { video, play: data.play, wmplay: data.wmplay && isTikTokMediaUrl(data.wmplay) ? data.wmplay : undefined };
  if (resolvedVideos.size >= 100) { const oldest = resolvedVideos.keys().next().value; if (oldest) resolvedVideos.delete(oldest); }
  resolvedVideos.set(data.id, { expires: Date.now() + 240_000, result });
  return result;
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
