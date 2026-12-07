import { expect, it } from "bun:test";
import { getTwitterVideo } from "./twitter-video.server";

it("shares extraction across Twitter and X links while keeping each video selection separate", async () => {
  const originalFetch = globalThis.fetch;
  const requested: string[] = [];
  globalThis.fetch = Object.assign(async (_url: unknown, options?: RequestInit) => {
    requested.push(JSON.parse(String(options?.body)).url);
    return Response.json({ formats: [{ label: "HD", type: "video", ext: "mp4", url: "https://video.twimg.com/example.mp4" }] });
  }, { preconnect: originalFetch.preconnect });

  try {
    await Promise.all([
      getTwitterVideo("https://twitter.com/example/status/12345?s=20"),
      getTwitterVideo("https://x.com/example/status/12345"),
    ]);
    await getTwitterVideo("https://x.com/example/status/12345?ref_src=test");
    await getTwitterVideo("https://x.com/example/status/12345/video/2");
    expect(requested).toEqual(["https://x.com/example/status/12345", "https://x.com/example/status/12345/video/2"]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
