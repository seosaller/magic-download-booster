import { afterEach, expect, it } from "bun:test";
import { getTikwmVideo as getTikTokVideo } from "./tiktok.server";

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });

it("resolves a public video when Tikwm returns images: null", async () => {
  globalThis.fetch = Object.assign(async () => Response.json({
    code: 0,
    data: {
      id: "7699541575289834759",
      title: "",
      images: null,
      play: "https://v19.tiktokcdn-us.com/video.mp4",
      size: 2029858,
    },
  }), { preconnect: originalFetch.preconnect });
  const result = await getTikTokVideo("https://www.tiktok.com/@mahimalik6958/video/7699541575289834759");
  expect(result.video.id).toBe("7699541575289834759");
  expect(result.play).toBe("https://v19.tiktokcdn-us.com/video.mp4");
});

it("returns slideshow photos and original audio for a photo post", async () => {
  globalThis.fetch = Object.assign(async () => Response.json({
    code: 0,
    data: {
      id: "7699541575289834760",
      images: ["https://www.tikwm.com/photo.jpg"],
      author: { nickname: "Creator", unique_id: "name", avatar: "https://www.tikwm.com/avatar.jpg" },
      play_count: 21908,
      comment_count: 0,
      share_count: 372,
      music: "https://v19.tiktokcdn-us.com/original.m4a",
    },
  }), { preconnect: originalFetch.preconnect });
  const result = await getTikTokVideo("https://www.tiktok.com/@name/photo/7699541575289834760");
  expect(result).toEqual({ slideshow: {
    id: "7699541575289834760",
    title: "TikTok slideshow",
    author: "Creator",
    username: "name",
    avatar: "https://www.tikwm.com/avatar.jpg",
    stats: { views: 21908, comments: 0, shares: 372 },
    photos: ["https://www.tikwm.com/photo.jpg"],
    audio: "https://v19.tiktokcdn-us.com/original.m4a",
  } });
});