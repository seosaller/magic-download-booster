import { expect, it } from "bun:test";
import { visibleDownloadLinks, visibleNativeSources, fallbackVideoSource } from "./facebook-download-options";

it("removes landscape and portrait 1080p while preserving higher native qualities", () => {
  const sources = [
    { label: "1080p", width: 1920, height: 1080, video: "landscape", audio: "audio" },
    { label: "1080p", width: 1080, height: 1620, video: "portrait", audio: "audio" },
    { label: "1216p", width: 1216, height: 1824, video: "higher", audio: "audio" },
    { label: "2K", width: 2560, height: 1440, video: "2k", audio: "audio" },
    { label: "4K", width: 2160, height: 3840, video: "4k", audio: "audio" },
  ];
  expect(visibleNativeSources(sources).map(source => source.video)).toEqual(["higher", "2k", "4k"]);
});

it("hides direct 1080p choices without removing 2K, HD, or SD", () => {
  const links = ["HD", "SD", "1080p", "1080P (1080×1920)", "Full HD", "2K"].map(quality => ({ quality, url: quality }));
  expect(visibleDownloadLinks(links).map(link => link.quality)).toEqual(["HD", "SD", "2K"]);
});

it("hides native choices explicitly labeled 1080p and retains portrait 2K", () => {
  const sources = [
    { label: "1080p", width: 1920, height: 1440, video: "1080", audio: "audio" },
    { label: "2K", width: 1440, height: 2560, video: "2k", audio: "audio" },
  ];
  expect(visibleNativeSources(sources).map(source => source.video)).toEqual(["2k"]);
});
it("keeps a 720p native stream only when no direct HD link is available", () => {
  const hd720 = { label: "720p", width: 720, height: 1280, video: "hd", audio: "a" };
  // A direct HD link already covers the download, so nothing is substituted.
  expect(fallbackVideoSource([], [{ quality: "HD" }])).toBeUndefined();
  expect(fallbackVideoSource([hd720], [{ quality: "HD" }])).toBeUndefined();
  // Without an HD link, the 720p native stream keeps a download available.
  expect(fallbackVideoSource([hd720], [{ quality: "SD" }])).toBe(hd720);
  // Nothing to offer when the source list is empty.
  expect(fallbackVideoSource([], [])).toBeUndefined();
});
