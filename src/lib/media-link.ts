import { facebookLinkError, facebookLinkSchema, isFacebookPageUrl } from "./facebook-link";
import { tiktokLinkError, tiktokLinkSchema } from "./tiktok";
import { socialLinkError, socialPlatforms, validSocialLink, type SocialPlatform } from "./social";

export const downloaderPlatforms = ["facebook", "tiktok", ...socialPlatforms] as const;
export type DownloaderPlatform = typeof downloaderPlatforms[number];

/** Route-independent detection: the pasted URL, never the current page, selects the resolver. */
export function detectDownloaderPlatform(value: string): DownloaderPlatform | null {
  const url = value.trim();
  if (facebookLinkSchema.safeParse(url).success) return "facebook";
  if (tiktokLinkSchema.safeParse(url).success) return "tiktok";
  return socialPlatforms.find(platform => validSocialLink(url, platform)) ?? null;
}

export function downloaderLinkError(value: string): string {
  const url = value.trim();
  if (!url) return "Paste a public video link first.";
  const platform = detectDownloaderPlatform(url);
  if (platform) return "";
  try {
    const parsed = new URL(url);
    if (isFacebookPageUrl(parsed)) return facebookLinkError(url);
    if (/(^|\.)tiktok\.com$/i.test(parsed.hostname)) return tiktokLinkError(url);
    for (const social of socialPlatforms) {
      if (social === "douyin" && /(^|\.)douyin\.com$/i.test(parsed.hostname)) return socialLinkError(url, social);
      if (social === "twitter" && /(^|\.)(twitter\.com|x\.com)$/i.test(parsed.hostname)) return socialLinkError(url, social);
      if (social === "threads" && /(^|\.)threads\.(com|net)$/i.test(parsed.hostname)) return socialLinkError(url, social);
    }
  } catch {
    return "Paste a complete public video link starting with https://.";
  }
  return "This link is not supported. Paste a public Facebook, TikTok, Douyin, Twitter/X or Threads video link.";
}

export function isSocialResolution(platform: DownloaderPlatform): platform is SocialPlatform {
  return (socialPlatforms as readonly string[]).includes(platform);
}
