import { useServerFn } from "@tanstack/react-start";
import { fetchFbVideo, type FbResult } from "./fbdl.functions";
import { fetchTikTok, resolveTikTokLink } from "./tiktok.functions";
import { fetchSocialVideo } from "./social.functions";
import { resolveTikTokInBrowser, type TikTokVideo, type TikTokSlideshow } from "./tiktok";
import { resolveTwitterInBrowser } from "./twitter-vx";
import type { GenVideo } from "./gendownload";
import type { SocialPlatform } from "./social";
import { isSocialResolution, type DownloaderPlatform } from "./media-link";

export type MediaResolution =
  | { platform: "facebook"; result: FbResult }
  | { platform: "tiktok"; video: TikTokVideo | TikTokSlideshow }
  | { platform: SocialPlatform; videos: GenVideo[]; warning: string };

export type NonFacebookResolution = Exclude<MediaResolution, { platform: "facebook" }>;

/** All routes share these exact resolvers; no provider is called until detection succeeds. */
export function useMediaResolver() {
  const facebook = useServerFn(fetchFbVideo);
  const tiktok = useServerFn(fetchTikTok);
  const canonicalTikTok = useServerFn(resolveTikTokLink);
  const social = useServerFn(fetchSocialVideo);
  return async (url: string, platform: DownloaderPlatform): Promise<MediaResolution> => {
    if (platform === "facebook") return { platform, result: await facebook({ data: { url } }) };
    if (platform === "tiktok") {
      const canonical = await canonicalTikTok({ data: { url } });
      url = canonical.url;
      // Browser-first avoids the shared server rate limit and a slow server retry chain.
      const local = await resolveTikTokInBrowser(url);
      if (local) return { platform, video: local };
      const result = await tiktok({ data: { url } });
      if (!result.ok) throw new Error(result.error);
      return { platform, video: "slideshow" in result.post ? result.post.slideshow : result.post.video };
    }
    if (platform === "twitter") {
      // Browser-first, like TikTok: the vx/fx mirrors usually answer
      // in the browser, so the server (and its GenDownload quota) is
      // only needed when both mirrors fail there.
      try {
        const local = await resolveTwitterInBrowser(url);
        return { platform, videos: [local], warning: "" };
      } catch {
        // Fall through to the server function, which retries the
        // mirrors and then falls back to GenDownload.
      }
    }
    if (!isSocialResolution(platform)) throw new Error("This video platform is not supported.");
    const result = await social({ data: { url, platform } });
    if (!result.ok) throw new Error(result.error);
    return { platform, videos: result.videos, warning: result.warning };
  };
}
