import { createServerFn } from "@tanstack/react-start";
import { socialRequestSchema } from "./social";

export const fetchSocialVideo = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => socialRequestSchema.parse(input))
  .handler(async ({ data }) => {
    try {
      if (data.platform === "twitter") {
        const { getTwitterVideo } = await import("./twitter-video.server");
        return { ok: true as const, videos: [await getTwitterVideo(data.url)], warning: "" };
      }
      const { extractGenDownload } = await import("./gendownload.server");
      let url = data.url;
      if (data.platform === "threads") {
        const { resolveThreadsPost, extractThreadsVideos } = await import("./threads.server");
        try {
          const signal = AbortSignal.timeout(8_000);
          url = await resolveThreadsPost(url, signal);
          const videos = await extractThreadsVideos(url, signal);
          if (videos.length) return { ok: true as const, videos, warning: "" };
        } catch (error) { console.error("Threads public extraction unavailable", error); }
      }
      return { ok: true as const, videos: [await extractGenDownload(url)], warning: data.platform === "threads" ? "The provider returned this video, but the complete post video list could not be verified. Try again if any videos are missing." : "" };
    } catch (error) {
      return { ok: false as const, error: error instanceof Error ? error.message : "Unable to retrieve the video. Please try again." };
    }
  });
