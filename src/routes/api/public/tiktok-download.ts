import { createFileRoute } from "@tanstack/react-router";
import { downloadFailure } from "@/lib/download-response";

export const Route = createFileRoute("/api/public/tiktok-download")({
  server: { handlers: { GET: async ({ request }) => {
    const query = new URL(request.url).searchParams;
    const id = query.get("id");
    const variant = query.get("variant");
    if (!id || !/^\d{10,25}$/.test(id) || !["video", "watermark", "thumbnail"].includes(variant || "")) return downloadFailure(request, "Invalid video download request.", 400);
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
