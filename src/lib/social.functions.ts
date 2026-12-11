import { createServerFn } from "@tanstack/react-start";
import { socialRequestSchema } from "./social";
import type { GenVideo } from "./gendownload";

// Best-effort Douyin fallback: the public iteminfo endpoint sometimes
// answers when GenDownload is busy. It is only tried after GenDownload
// has failed, and only used when it returns a usable direct video URL;
// any failure here silently keeps the GenDownload result or error.
async function fetchDouyinItemInfo(url: string): Promise<GenVideo | null> {
  const match = /\/video\/(\d+)/.exec(url);
  if (!match) return null;
  try {
    const response = await fetch(
      `https://www.iesdouyin.com/web/api/v2/aweme/iteminfo/?item_ids=${match[1]}`,
      {
        signal: AbortSignal.timeout(10_000),
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36",
          Referer: "https://www.douyin.com/",
        },
      },
    );
    if (!response.ok) return null;
    const data = await response.json();
    const aweme = data?.item_list?.[0];
    const video = aweme?.video;
    const playUrls: unknown[] = Array.isArray(video?.play_addr?.url_list)
      ? video.play_addr.url_list
      : [];
    const playUrl = playUrls.find(
      (entry): entry is string =>
        typeof entry === "string" && entry.startsWith("https://"),
    );
    if (!playUrl) return null;
    const coverUrls: unknown[] = Array.isArray(video?.cover?.url_list)
      ? video.cover.url_list
      : [];
    const thumbnail = typeof coverUrls[0] === "string" ? coverUrls[0] : "";
    return {
      title:
        typeof aweme?.desc === "string" && aweme.desc ? aweme.desc : "Douyin video",
      author: typeof aweme?.author?.nickname === "string" ? aweme.author.nickname : "",
      thumbnail,
      formats: [{ label: "HD", ext: "mp4", size: 0, url: playUrl }],
    };
  } catch {
    return null;
  }
}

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
      if (data.platform === "douyin") {
        try {
          return { ok: true as const, videos: [await extractGenDownload(url)], warning: "" };
        } catch (error) {
          const fallback = await fetchDouyinItemInfo(url);
          if (fallback) return { ok: true as const, videos: [fallback], warning: "" };
          throw error;
        }
      }
      return { ok: true as const, videos: [await extractGenDownload(url)], warning: data.platform === "threads" ? "The provider returned this video, but the complete post video list could not be read." : "" };
    } catch (error) {
      return { ok: false as const, error: error instanceof Error ? error.message : "Unable to retrieve the video. Please try again." };
    }
  });
