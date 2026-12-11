import { createFileRoute } from "@tanstack/react-router";
import { isGenDownloadMediaUrl } from "@/lib/gendownload";
import { downloadFailure } from "@/lib/download-response";

export const Route = createFileRoute("/api/public/social-download")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const query = new URL(request.url).searchParams;
        const url = query.get("url") || "";
        const thumbnail = query.get("type") === "thumbnail";
        if (!isGenDownloadMediaUrl(url)) return downloadFailure(request, "Invalid media download request.", 400);
        const name = (query.get("name") || "video").replace(/[^a-z0-9_-]/gi, ".").slice(0, 100);
        try {
          const { pullGenMedia, extractGenDownload } = await import("@/lib/gendownload.server");
          let response: Response;
          try {
            response = await pullGenMedia(url, thumbnail ? null : request.headers.get("range"));
          } catch (error) {
            // Twitter mirror media the proxy could not fetch (empty or
            // rejected upstream): re-resolve the same tweet via hardened
            // GenDownload and serve its stream URL instead. The tweet URL
            // and the requested quality arrive as ?source= and ?label=
            // on Twitter download buttons.
            const source = query.get("source") || "";
            const label = query.get("label") || "";
            if (!source) throw error;
            const video = await extractGenDownload(source);
            const fallback = video.formats.find((format) => format.label === label) ?? video.formats[0];
            if (!fallback) throw error;
            response = await pullGenMedia(fallback.url, thumbnail ? null : request.headers.get("range"));
          }
          const type = response.headers.get("content-type") || "";
          const length = response.headers.get("content-length");
          if (!response.ok || !response.body || (length !== null && Number(length) <= 0) || !(thumbnail ? /image\/(jpeg|png|webp|avif)/i.test(type) : /video\/|application\/octet-stream/i.test(type))) { await response.body?.cancel(); return downloadFailure(request, "Unable to download this media. Please process the link again."); }
          const ext = /\.webm/i.test(type) ? "webm" : /\.quicktime/i.test(type) ? "mov" : "mp4";
          const headers = new Headers({ "Content-Type": type, "Content-Disposition": thumbnail ? "inline" : `attachment; filename="${name}.${ext}"`, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Access-Control-Allow-Origin": "*" });
          for (const key of ["content-length", "content-range", "accept-ranges"]) { const value = response.headers.get(key); if (value) headers.set(key, value); }
          return new Response(response.body, { status: response.status, headers });
        } catch { return downloadFailure(request, "Unable to download this video. Please process the link again."); }
      },
    },
  },
});
