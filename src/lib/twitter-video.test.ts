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

// fx returns the same video in three mp4 qualities, one per resolution,
// plus an m3u8 playlist that must be excluded. The mp4 URL itself
// carries the variant size (.../vid/avc1/<W>x<H>/...).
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
              url: "https://video.twimg.com/amplify_video/2131057606517006336/vid/avc1/320x568/low.mp4?tag=29",
              container: "mp4",
              bitrate: 632000,
            },
            {
              url: "https://video.twimg.com/amplify_video/2131057606517006336/vid/avc1/480x852/mid.mp4?tag=29",
              container: "mp4",
              bitrate: 950000,
            },
            {
              url: "https://video.twimg.com/amplify_video/2131057606517006336/vid/avc1/720x1280/high.mp4?tag=29",
              container: "mp4",
              bitrate: 2176000,
            },
            {
              url: "https://video.twimg.com/amplify_video/2131057606517006336/vid/avc1/720x1280/pl/playlist.m3u8?tag=29",
              container: "m3u8",
              bitrate: 0,
            },
          ],
        },
      ],
    },
  },
};

const GEN_BODY = {
  formats: [{ label: "HD", type: "video", ext: "mp4", filesize: 0, url: "https://video.twimg.com/hd.mp4" }],
  title: "Example tweet",
  author: "Example",
  thumbnail: "https://video.twimg.com/thumb.jpg",
};

// The mock distinguishes the three providers by host, so each test can
// control which of vx / fx / GenDownload succeeds.
const installFetch = (mode: "vx-ok" | "fx-ok" | "both-ok" | "gen-only") => {
  const calls = { vx: [] as string[], fx: [] as string[], gen: [] as string[] };
  const ok = (body: unknown, status = 200) => ({
    ok: status < 400,
    status,
    json: async () => body,
  });
  globalThis.fetch = async (input: any) => {
    const url = String(input);
    if (url.startsWith("https://api.vxtwitter.com/")) {
      calls.vx.push(url);
      return mode === "vx-ok" || mode === "both-ok"
        ? ok(VX_BODY)
        : ok(undefined, 503);
    }
    if (url.startsWith("https://api.fxtwitter.com/")) {
      calls.fx.push(url);
      return mode === "fx-ok" || mode === "both-ok"
        ? ok(FX_BODY)
        : ok(undefined, 503);
    }
    if (url.startsWith("https://gendownload.com/api/extract")) {
      calls.gen.push(url);
      return ok(GEN_BODY);
    }
    throw new Error(`unexpected fetch: ${url}`);
  };
  return calls;
};

it("shares extraction between concurrent callers and dedupes repeated calls", async () => {
  const calls = installFetch("vx-ok");
  const [first, second] = await Promise.all([
    getTwitterVideo("https://x.com/pawprintsdaily6/status/12345"),
    getTwitterVideo("https://x.com/pawprintsdaily6/status/12345"),
  ]);
  expect(first).toBe(second);
  const cached = await getTwitterVideo(
    "https://x.com/pawprintsdaily6/status/12345/video/2",
  );
  expect(cached.formats[0]).toEqual({
    ext: "mp4",
    label: "720p",
    size: 0,
    url: "https://video.twimg.com/amplify_video/2131057606517006336/vid/avc1/720x1280/SXMBJzLeJAekqWor.mp4",
  });
  // Both mirrors are fetched for each distinct status id, even when vx
  // succeeds — fx is no longer skipped — while GenDownload is not used.
  expect(calls.vx).toEqual([
    "https://api.vxtwitter.com/pawprintsdaily6/status/12345",
    "https://api.vxtwitter.com/pawprintsdaily6/status/12345",
  ]);
  expect(calls.fx).toEqual([
    "https://api.fxtwitter.com/pawprintsdaily6/status/12345",
    "https://api.fxtwitter.com/pawprintsdaily6/status/12345",
  ]);
  expect(calls.gen).toEqual([]);
});

it("returns fx's 720p + 480p + 320p in that order when both mirrors succeed", async () => {
  const calls = installFetch("both-ok");
  const video = await getTwitterVideo(
    "https://x.com/pawprintsdaily6/status/24680",
  );
  // Exactly fx's three qualities, in descending order — the same
  // labels and mp4 download behaviour as the old GenDownload result.
  expect(video.formats.map((format) => format.label)).toEqual([
    "720p",
    "480p",
    "320p",
  ]);
  expect(video.formats.map((format) => format.url)).toEqual([
    "https://video.twimg.com/amplify_video/2131057606517006336/vid/avc1/720x1280/high.mp4?tag=29",
    "https://video.twimg.com/amplify_video/2131057606517006336/vid/avc1/480x852/mid.mp4?tag=29",
    "https://video.twimg.com/amplify_video/2131057606517006336/vid/avc1/320x568/low.mp4?tag=29",
  ]);
  // vx metadata is still preferred: its title and thumbnail win over fx.
  expect(video.title).toBe("Example tweet");
  expect(video.thumbnail).toContain("0yN2GuNIDuxgTVY_");
  expect(calls.vx).toHaveLength(1);
  expect(calls.fx).toHaveLength(1);
  expect(calls.gen).toEqual([]);
});

it("returns vx's single format when fx fails", async () => {
  const calls = installFetch("vx-ok");
  const video = await getTwitterVideo(
    "https://x.com/pawprintsdaily6/status/11223",
  );
  expect(video.formats).toEqual([
    {
      ext: "mp4",
      label: "720p",
      size: 0,
      url: "https://video.twimg.com/amplify_video/2131057606517006336/vid/avc1/720x1280/SXMBJzLeJAekqWor.mp4",
    },
  ]);
  expect(calls.gen).toEqual([]);
});

it("falls back to fxTwitter when vxTwitter fails", async () => {
  const calls = installFetch("fx-ok");
  const video = await getTwitterVideo(
    "https://x.com/pawprintsdaily6/status/54321",
  );
  expect(video.formats.map((format) => format.label)).toEqual([
    "720p",
    "480p",
    "320p",
  ]);
  expect(video.formats[0]).toEqual({
    ext: "mp4",
    label: "720p",
    size: 0,
    url: "https://video.twimg.com/amplify_video/2131057606517006336/vid/avc1/720x1280/high.mp4?tag=29",
  });
  expect(calls.vx).toEqual([
    "https://api.vxtwitter.com/pawprintsdaily6/status/54321",
  ]);
  expect(calls.fx).toEqual([
    "https://api.fxtwitter.com/pawprintsdaily6/status/54321",
  ]);
  expect(calls.gen).toEqual([]);
});

it("falls back to GenDownload when both mirrors fail", async () => {
  const calls = installFetch("gen-only");
  const video = await getTwitterVideo(
    "https://x.com/pawprintsdaily6/status/99999",
  );
  expect(video.formats).toEqual([
    { label: "HD", ext: "mp4", size: 0, url: "https://video.twimg.com/hd.mp4" },
  ]);
  expect(calls.vx).toHaveLength(1);
  expect(calls.fx).toHaveLength(1);
  expect(calls.gen).toHaveLength(1);
});

it("parses vxTwitter and fxTwitter formats", () => {
  const vx = parseVxTwitter(VX_BODY);
  expect(vx?.formats.map((format) => format.label)).toEqual(["720p"]);
  const fx = parseFxTwitter(FX_BODY);
  // One format per resolution, highest bitrate each, m3u8 excluded.
  expect(fx?.formats.map((format) => format.label)).toEqual([
    "720p",
    "480p",
    "320p",
  ]);
  expect(fx?.formats.map((format) => format.url)).toEqual([
    "https://video.twimg.com/amplify_video/2131057606517006336/vid/avc1/720x1280/high.mp4?tag=29",
    "https://video.twimg.com/amplify_video/2131057606517006336/vid/avc1/480x852/mid.mp4?tag=29",
    "https://video.twimg.com/amplify_video/2131057606517006336/vid/avc1/320x568/low.mp4?tag=29",
  ]);
  expect(fx?.title).toBe("Example tweet");
  const evil = parseFxTwitter({
    tweet: {
      text: "evil",
      author: { screen_name: "evil", name: "Evil" },
      media: {
        videos: [
          {
            url: "https://evil.example.com/video.mp4",
            thumbnail_url: "https://evil.example.com/thumb.jpg",
            width: 720,
            height: 1280,
            formats: [
              {
                url: "https://evil.example.com/video.mp4",
                container: "mp4",
                bitrate: 1,
              },
            ],
          },
        ],
      },
    },
  });
  expect(evil).toBeNull();
});
