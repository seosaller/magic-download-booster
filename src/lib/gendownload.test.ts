import { afterEach, expect, it } from "bun:test";
import { isGenDownloadMediaUrl, normalizeGenVideo } from "./gendownload";
import { extractGenDownload } from "./gendownload.server";
import { getTikTokVideo } from "./tiktok.server";

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

it("keeps original playable video instead of music-only audio", () => {
  const video = normalizeGenVideo({
    title: "Clip",
    formats: [
      { type: "video", label: "720p", ext: "mp4", filesize: 2029858, url: "https://gendownload.com/api/stream?t=abc&i=0" },
      { type: "audio", label: "MP3", ext: "mp3", filesize: 123, url: "https://gendownload.com/api/stream?t=abc&i=1" },
    ],
  });
  expect(video.formats).toHaveLength(1);
  expect(video.formats[0]?.size).toBe(2029858);
  expect(video.formats[0]?.label).toBe("720p");
  expect(video.audioFormats?.[0]?.url).toBe("https://gendownload.com/api/stream?t=abc&i=1");
});

it("rejects arbitrary outbound addresses and fake GenDownload domains", () => {
  expect(isGenDownloadMediaUrl("https://127.0.0.1/video.mp4")).toBe(false);
  expect(isGenDownloadMediaUrl("https://gendownload.com.evil.example/api/stream?t=x&i=0")).toBe(false);
  expect(isGenDownloadMediaUrl("https://gendownload.com/api/extract")).toBe(false);
  expect(isGenDownloadMediaUrl("https://dl.gendownload.com/api/stream?t=x&i=0")).toBe(true);
});

it("uses GenDownload as the alternative when Tikwm cannot resolve", async () => {
  let calls = 0;
  globalThis.fetch = Object.assign(async (input: string | URL | Request) => {
    calls++;
    if (String(input).includes("tikwm.com")) return new Response("Unavailable", { status: 503 });
    return Response.json({ title: "Alternative", formats: [{ type: "video", ext: "mp4", label: "720p", filesize: 2004627, url: "https://dl.gendownload.com/api/stream?t=test&i=0" }] });
  }, { preconnect: originalFetch.preconnect });
  const result = await getTikTokVideo("https://www.tiktok.com/@user/video/7000000000000000999");
  expect(result.video.size).toBe(2004627);
  expect(result.play).toBe("https://dl.gendownload.com/api/stream?t=test&i=0");
  expect(calls).toBe(4);
});

const GEN_SUCCESS = {
  title: "Retry clip",
  formats: [
    { type: "video", ext: "mp4", label: "720p", filesize: 1000, url: "https://dl.gendownload.com/api/stream?t=retry&i=0" },
  ],
};

// Each GenDownload test uses its own URL because successful results
// are cached for 45s keyed by URL.
function installGenDownloadMock(handler: (attempt: number) => Response) {
  let attempts = 0;
  globalThis.fetch = Object.assign(
    async () => {
      attempts++;
      return handler(attempts);
    },
    { preconnect: originalFetch.preconnect },
  );
  return { attempts: () => attempts };
}

it("retries a 429 once and then succeeds", async () => {
  const state = installGenDownloadMock((attempt) =>
    attempt === 1
      ? new Response("Too Many Requests", { status: 429, headers: { "Retry-After": "0" } })
      : Response.json(GEN_SUCCESS),
  );
  const video = await extractGenDownload("https://www.tiktok.com/@user/video/7000000000000000001");
  expect(state.attempts()).toBe(2);
  expect(video.title).toBe("Retry clip");
  expect(video.formats[0]?.url).toBe("https://dl.gendownload.com/api/stream?t=retry&i=0");
});

it("reports the provider as busy only after all three attempts fail", async () => {
  const state = installGenDownloadMock(() => new Response("Unavailable", { status: 503 }));
  await expect(
    extractGenDownload("https://www.tiktok.com/@user/video/7000000000000000002"),
  ).rejects.toThrow("The video provider is temporarily busy. Please try again shortly.");
  expect(state.attempts()).toBe(3);
});

it("does not retry a non-retryable status", async () => {
  const state = installGenDownloadMock(() => new Response("Not Found", { status: 404 }));
  await expect(
    extractGenDownload("https://www.tiktok.com/@user/video/7000000000000000003"),
  ).rejects.toThrow("Could not extract this video. Please check the link and try again.");
  expect(state.attempts()).toBe(1);
});

it("shares one extraction across concurrent callers and caches the result", async () => {
  const state = installGenDownloadMock(() => Response.json(GEN_SUCCESS));
  const url = "https://www.tiktok.com/@user/video/7000000000000000004";
  const [first, second] = await Promise.all([extractGenDownload(url), extractGenDownload(url)]);
  expect(first).toBe(second);
  const third = await extractGenDownload(url);
  expect(third).toBe(first);
  expect(state.attempts()).toBe(1);
});
