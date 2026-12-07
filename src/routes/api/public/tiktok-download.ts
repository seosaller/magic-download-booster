import { createFileRoute } from "@tanstack/react-router";
import { isTikTokMediaUrl } from "@/lib/tiktok";
import { downloadFailure } from "@/lib/download-response";

export const Route = createFileRoute("/api/public/tiktok-download")({
  server: { handlers: { GET: async ({ request }) => {
    const query = new URL(request.url).searchParams;
    const id = query.get("id");
    const variant = query.get("variant");
    if (!id || !/^\d{10,25}$/.test(id)) return downloadFailure(request, "Invalid TikTok download request.", 400);
    if (variant === "photo" || variant === "audio") return downloadSlideMedia(request, query, id, variant);
    if (variant !== "video" && variant !== "watermark" && variant !== "thumbnail") return downloadFailure(request, "Invalid video download request.", 400);
    try {
      const { getTikTokVideo, pullTikTokMedia } = await import("@/lib/tiktok.server");
      const thumbnail = variant === "thumbnail";
      // Start with the deterministic media URL. Re-resolve only if that source fails.
      const direct = thumbnail ? `https://www.tikwm.com/video/cover/${id}.webp` : `https://www.tikwm.com/video/media/${variant === "watermark" ? "wmplay" : "play"}/${id}.mp4`;
      const range = thumbnail ? null : request.headers.get("range");
      let upstream = await pullTikTokMedia(direct, range).catch(() => undefined);
      if (!upstream?.ok) {
        await upstream?.body?.cancel();
        const source = await getTikTokVideo(`https://www.tiktok.com/@video/video/${id}`).catch(() => undefined);
        const target = thumbnail ? source?.video.cover : variant === "watermark" ? source?.wmplay : source?.play;
        if (target && target !== direct) upstream = await pullTikTokMedia(target, range).catch(() => undefined);
      }
      const contentType = upstream?.headers.get("content-type") || "";
      if (!upstream?.ok || !upstream.body || !(thumbnail ? /^image\/(jpeg|png|webp|avif)(;|$)/i.test(contentType) : /video\/|application\/octet-stream/i.test(contentType))) { await upstream?.body?.cancel(); return downloadFailure(request, "The media is temporarily unavailable or expired. Please process the link again."); }
      const ext = /webm/i.test(contentType) ? "webm" : /quicktime/i.test(contentType) ? "mov" : "mp4";
      const headers = new Headers({ "Content-Type": contentType, "Content-Disposition": thumbnail ? "inline" : `attachment; filename="tiktok-${id}${variant === "watermark" ? "-watermark" : ""}.${ext}"`, "Cache-Control": thumbnail ? "public, max-age=300" : "no-store", "X-Content-Type-Options": "nosniff" });
      for (const name of ["content-length", "content-range", "accept-ranges"]) { const value = upstream.headers.get(name); if (value) headers.set(name, value); }
      return new Response(upstream.body, { status: upstream.status, headers });
    } catch { return downloadFailure(request, "Unable to retrieve the TikTok video. Please try again shortly."); }
  } } },
});

async function downloadSlideMedia(request: Request, query: URLSearchParams, id: string, variant: "photo" | "audio") {
  const target = query.get("url") || "";
  const index = query.get("index") || "";
  if (target.length > 4096 || !isTikTokMediaUrl(target) || (variant === "photo" && !/^([1-9]|[12]\d|3[0-5])$/.test(index))) {
    return downloadFailure(request, "Invalid TikTok slideshow media.", 400);
  }
  try {
    const { pullTikTokMedia } = await import("@/lib/tiktok.server");
    const upstream = await pullTikTokMedia(target, null, true);
    const type = (upstream?.headers.get("content-type") || "").split(";")[0]?.toLowerCase();
    const extensions: Record<string, string> = variant === "photo"
      ? { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/avif": "avif" }
      : { "audio/mpeg": "mp3", "audio/mp3": "mp3", "audio/mp4": "m4a", "audio/aac": "aac", "audio/ogg": "ogg", "audio/wav": "wav" };
    const ext = type ? extensions[type] : undefined;
    if (!upstream?.ok || !upstream.body || !ext) {
      await upstream?.body?.cancel();
      return downloadFailure(request, "The slideshow media may have expired. Process the TikTok link again.");
    }
    const name = variant === "photo" ? `slide-${index}` : "audio";
    const headers = new Headers({
      "Content-Type": type!,
      "Content-Disposition": `attachment; filename="tiktok-${id}-${name}.${ext}"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    });
    const length = upstream.headers.get("content-length");
    if (length) headers.set("Content-Length", length);
    return new Response(upstream.body, { headers });
  } catch {
    return downloadFailure(request, "Unable to download TikTok slideshow media. Please try again.");
  }
}
