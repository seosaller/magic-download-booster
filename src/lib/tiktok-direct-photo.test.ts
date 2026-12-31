import { afterEach, expect, it } from "bun:test";
import { hasNativeSinglePhotoVideo, resolveTikTokInBrowser } from "./tiktok";
import { getTikwmVideo } from "./tiktok.server";
const original = globalThis.fetch;
afterEach(() => { globalThis.fetch = original; });
const photo = "https://www.tikwm.com/photo.jpg";
const play = "https://www.tikwm.com/video.mp4";
const native = { images: [photo], play, size: 800000, duration: 32.5 };
it("only prefers a reported complete native playable file for a single image", () => {
  expect(hasNativeSinglePhotoVideo(native)).toBe(true);
  expect(hasNativeSinglePhotoVideo({...native, duration: 0})).toBe(false);
  expect(hasNativeSinglePhotoVideo({...native, size: 0})).toBe(false);
  expect(hasNativeSinglePhotoVideo({...native, images: [photo, photo]})).toBe(false);
  expect(hasNativeSinglePhotoVideo({...native, play: "https://untrusted.example/video.mp4"})).toBe(false);
  expect(hasNativeSinglePhotoVideo({...native, images: ["http://untrusted.example/x.jpg"]})).toBe(false);
});
it("routes a static post with a provider-supplied native video through normal video resolution", async () => {
 const id = "7890000000000000001";
 globalThis.fetch = Object.assign(async () => Response.json({code: 0, data: {id, ...native}}), {preconnect: original.preconnect});
 const url = `https://www.tiktok.com/@fixture/photo/${id}`;
 const browser = await resolveTikTokInBrowser(url);
 expect(browser && !("photos" in browser) && browser.source).toBe(play);
 const server = await getTikwmVideo(url);
 expect("video" in server && server.play).toBe(play);
});
it("keeps image-only posts available for direct image download without manufacturing a video", async () => {
 const id = "7890000000000000002";
 globalThis.fetch = Object.assign(async () => Response.json({code: 0, data: {id, images: [photo]}}), {preconnect: original.preconnect});
 const url = `https://www.tiktok.com/@fixture/photo/${id}`;
 const browser = await resolveTikTokInBrowser(url);
 expect(browser && "photos" in browser && browser.photos).toEqual([photo]);
 const server = await getTikwmVideo(url);
 expect("slideshow" in server && server.slideshow.photos).toEqual([photo]);
});
