import { expect, it } from "bun:test";
import { getTwitterVideo } from "./twitter-video.server";
import { parseFxTwitter, parseVxTwitter } from "./twitter-vx";

const VX_BODY = {
  media_extended: [
    {
      type: "video",
      url: "https://video.twimg.com/amplify_video/2131057606517006336/vid/avc1/720x1280/SXMBJzLeJAekqWor.mp4",
      thumbnail_url:
        "https://pbs.twimg.com/amplify_video_thumb/2131057606517006336/img/0yN2GuNIDuxgTVY_.jpg",
      duration_millis: 15041,
      size: { width: 720, height: 1280 },
    },
  ],
  mediaURLs: [
    "https://video.twimg.com/amplify_video/2131057606517006336/vid/avc1/720x1280/SXMBJzLeJAekqWor.mp4",
  ],
  text: "Example tweet",
  user_screen_name: "example",
  tweetID: "12345",
};

const FX_BODY = {
  code: 200,
  tweet: {
    text: "Example tweet",
    author: { screen_name: "example", name: "Example" },
    media: {
      videos: [
        {
          url: "https://video.twimg.com/amplify_video/2131057606517006336/vid/avc1/720x1280/low.mp4?tag=29",
          thumbnail_url:
            "https://pbs.twimg.com/amplify_video_thumb/2131057606517006336/img/0yN2GuNIDuxgTVY_.jpg",
          duration: 15.041,
          width: 720,
          height: 1280,
          formats: [
            {
              url: "https://video.twimg.com/amplify_video/2131057606517006336/vid/avc1/720x1280/low.mp4?tag=29",
              container: "mp4",
              bitrate: 632000,
            },
            {
              url: "https://video.twimg.com/amplify_video/2131057606517006336/vid/avc1/720x1280/mid.mp4?tag=29",
              container: "mp4",
              bitrate: 950000,
            },
            {
              url: "https://video.twimg.com/amplify_video/2131057606517006336/vid/avc1/720x1280/high.mp4?tag=29",
              container: "mp4",
              bitrate: 2176000,
            },
          ],
        },
      ],
    },
  },
};

const GEN_BODY = {
  formats: [
    { label: "HD", type: "video", ext: "mp4", url: "https://video.twimg.com/example.mp4" },
  ],
};

type FetchCalls = { vx: string[]; fx: string[]; gen: string[] };

// The mock answers per provider: vxTwitter/fxTwitter GETs return their
// own JSON shapes, GenDownload POSTs return GenDownload-shaped JSON.
// Each test uses its own status id because getTwitterVideo caches
// results for 45s keyed by status id.
function installFetch(mode: "vx-ok" | "fx-ok" | "gen-only") {
  const originalFetch = globalThis.fetch;
  const calls: FetchCalls = { vx: [], fx: [], gen: [] };
  globalThis.fetch = Object.assign(
    async (input: unknown, options?: RequestInit) => {
      const url = String(input);
      if (url.includes("api.vxtwitter.com")) {
        calls.vx.push(url);
        if (mode === "vx-ok") return Response.json(VX_BODY);
        return new Response("Unavailable", { status: 503 });
      }
      if (url.includes("api.fxtwitter.com")) {
        calls.fx.push(url);
        if (mode === "fx-ok") return Response.json(FX_BODY);
        return new Response("Unavailable", { status: 503 });
      }
      if (url.includes("gendownload.com/api/extract")) {
        calls.gen.push(JSON.parse(String(options?.body)).url);
        return Response.json(GEN_BODY);
      }
      return new Response("Not Found", { status: 404 });
    },
    { preconnect: originalFetch.preconnect },
  );
  return {
    calls,
    restore: () => {
      globalThis.fetch = originalFetch;
    },
  };
}

it("shares extraction across Twitter and X links while keeping each video selection separate", async () => {
  const { calls, restore } = installFetch("vx-ok");
  try {
    await Promise.all([
      getTwitterVideo("https://twitter.com/example/status/12345?s=20"),
      getTwitterVideo("https://x.com/example/status/12345"),
    ]);
    const cached = await getTwitterVideo("https://x.com/example/status/12345?ref_src=test");
    expect(cached.formats[0]?.url).toBe(
      "https://video.twimg.com/amplify_video/2131057606517006336/vid/avc1/720x1280/SXMBJzLeJAekqWor.mp4",
    );
    expect(cached.formats[0]?.label).toBe("720p");
    await getTwitterVideo("https://x.com/example/status/12345/video/2");
    // One vxTwitter call per distinct status id + video selection:
    // the concurrent Twitter/X pair shares one call, the ref_src link
    // is served from cache, and /video/2 is a separate selection.
    expect(calls.vx).toEqual([
      "https://api.vxtwitter.com/example/status/12345",
      "https://api.vxtwitter.com/example/status/12345",
    ]);
    // vxTwitter succeeded, so neither fxTwitter nor GenDownload runs.
    expect(calls.fx).toEqual([]);
    expect(calls.gen).toEqual([]);
  } finally {
    restore();
  }
});

it("falls back to fxTwitter when vxTwitter is unavailable", async () => {
  const { calls, restore } = installFetch("fx-ok");
  try {
    const video = await getTwitterVideo("https://x.com/example/status/67890");
    expect(calls.vx).toEqual(["https://api.vxtwitter.com/example/status/67890"]);
    expect(calls.fx).toEqual(["https://api.fxtwitter.com/example/status/67890"]);
    expect(calls.gen).toEqual([]);
    // Only the highest-bitrate mp4 variant of the 720p video is kept.
    expect(video.formats).toHaveLength(1);
    expect(video.formats[0]?.label).toBe("720p");
    expect(video.formats[0]?.url).toBe(
      "https://video.twimg.com/amplify_video/2131057606517006336/vid/avc1/720x1280/high.mp4?tag=29",
    );
  } finally {
    restore();
  }
});

it("falls back to GenDownload when both mirrors are unavailable", async () => {
  const { calls, restore } = installFetch("gen-only");
  try {
    const video = await getTwitterVideo("https://x.com/example/status/13579");
    expect(calls.vx).toEqual(["https://api.vxtwitter.com/example/status/13579"]);
    expect(calls.fx).toEqual(["https://api.fxtwitter.com/example/status/13579"]);
    expect(calls.gen).toEqual(["https://x.com/example/status/13579"]);
    expect(video.formats[0]?.url).toBe("https://video.twimg.com/example.mp4");
  } finally {
    restore();
  }
});

it("parses vxTwitter and fxTwitter responses, keeping only direct twimg mp4s", () => {
  const vx = parseVxTwitter(VX_BODY);
  expect(vx?.formats).toHaveLength(1);
  expect(vx?.formats[0]?.label).toBe("720p");
  expect(vx?.title).toBe("Example tweet");
  expect(vx?.author).toBe("example");
  expect(parseVxTwitter({})).toBeNull();
  expect(parseVxTwitter({ media_extended: [{ type: "photo", url: "https://pbs.twimg.com/media/example.jpg" }] })).toBeNull();

  const fx = parseFxTwitter(FX_BODY);
  expect(fx?.formats).toHaveLength(1);
  expect(fx?.formats[0]?.url).toContain("high.mp4");
  expect(parseFxTwitter({ code: 200, tweet: { media: { videos: [] } } })).toBeNull();
  // A mirror URL outside the Twitter hosts is rejected, not trusted.
  expect(
    parseFxTwitter({
      tweet: {
        media: {
          videos: [
            {
              width: 720,
              formats: [{ url: "https://evil.example.com/video.mp4", container: "mp4", bitrate: 1000 }],
            },
          ],
        },
      },
    }),
  ).toBeNull();
});
