import { expect, it } from "bun:test";
import { tiktokSinglePhotoVideoArgs, TIKTOK_SINGLE_PHOTO_SECONDS } from "./tiktok-photo-video";

it("loops a still frame as a finite, silent, compatible H.264 MP4", () => {
  const args = tiktokSinglePhotoVideoArgs("slide-0.jpg", "slideshow.mp4");
  expect(args.slice(0, 8)).toEqual(["-loop", "1", "-framerate", "12", "-i", "slide-0.jpg", "-t", "5"]);
  expect(TIKTOK_SINGLE_PHOTO_SECONDS).toBe(5);
  expect(args).toContain("-an");
  expect(args).toContain("libx264");
  expect(args).toContain("format=yuv420p");
  expect(args.at(-1)).toBe("slideshow.mp4");
  expect(args).not.toContain("sound");
});
