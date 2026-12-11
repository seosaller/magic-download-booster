import { afterEach, expect, it } from "bun:test";
import { canonicalTikTokPost, resolveTikTokInBrowser, TIKTOK_BROWSER_TIMEOUT_MS } from "./tiktok";
import { getTikTokPost, getTikwmVideo, parsePublicTikTokPost, resolveTikTokCanonical, tikwmRetryDelay } from "./tiktok.server";

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });
function mockFetch(handler: (url: string, init?: RequestInit) => Promise<Response>) {
  globalThis.fetch = Object.assign(async (input: RequestInfo | URL, init?: RequestInit) => handler(String(input), init), { preconnect: originalFetch.preconnect });
}
const media = "https://v19.tiktokcdn-us.com/video.mp4";
const full = (id: string) => `https://www.tiktok.com/@creator/video/${id}`;

for (const [index, short] of ["https://vm.tiktok.com/ZN8CVXwAX/", "https://vt.tiktok.com/AB123/", "https://www.tiktok.com/t/ABC456/"].entries()) {
  it(`canonicalizes ${new URL(short).hostname}${new URL(short).pathname} before a provider request`, async () => {
    const id = String(7715810840963796245n + BigInt(index));
    const calls: string[] = [];
    mockFetch(async (url, init) => {
      calls.push(url);
      if (url === short) {
        expect(init?.redirect).toBe("manual");
        return new Response(null, { status: 301, headers: { Location: full(id) + "?_r=1" } });
      }
      expect(new URLSearchParams(String(init?.body)).get("url")).toBe(full(id));
      return Response.json({ code: 0, data: { id, play: media } });
    });
    const result = await getTikwmVideo(short);
    expect("video" in result && result.video.id).toBe(id);
    expect(calls).toEqual([short, "https://www.tikwm.com/api/"]);
    expect((await resolveTikTokCanonical(short)).id).toBe(id);
    expect(calls.length).toBe(2);
  });
}

it("rejects unsafe short-link redirects before fetching their destination", async () => {
  let calls = 0;
  mockFetch(async () => { calls++; return new Response(null, { status: 302, headers: { Location: "https://127.0.0.1/private" } }); });
  await expect(resolveTikTokCanonical("https://vm.tiktok.com/UNSAFE/")).rejects.toThrow("unsupported share redirect");
  expect(calls).toBe(1);
});

it("uses the canonical photo kind and id in browser-first resolution", async () => {
  const id = "7715810840963796250";
  const canonical = `https://www.tiktok.com/@creator/photo/${id}`;
  let resolved = false;
  mockFetch(async (_url, init) => {
    expect(resolved).toBe(true);
    expect(new URLSearchParams(String(init?.body)).get("url")).toBe(canonical);
    return Response.json({ code: 0, data: { id, images: ["https://www.tikwm.com/photo.jpg"] } });
  });
  const result = await resolveTikTokInBrowser("https://vt.tiktok.com/PHOTO/", async () => { resolved = true; return canonical; });
  expect(result?.id).toBe(id);
  expect(result && "photos" in result && result.photos.length).toBe(1);
});

it("gives the browser Tikwm request at least ten seconds", async () => {
  const timeout = AbortSignal.timeout;
  const deadlines: number[] = [];
  AbortSignal.timeout = (ms: number) => { deadlines.push(ms); return timeout(ms); };
  try {
    mockFetch(async () => Response.json({ code: 0, data: { id: "7715810840963796251", play: media } }));
    expect((await resolveTikTokInBrowser(full("7715810840963796251")))?.id).toBe("7715810840963796251");
    expect(TIKTOK_BROWSER_TIMEOUT_MS).toBeGreaterThanOrEqual(10_000);
    expect(deadlines).toEqual([12_000]);
  } finally { AbortSignal.timeout = timeout; }
});

for (const limited of ["http", "body"]) {
  it(`switches immediately from a Tikwm ${limited} limit to GenDownload with a resolved short-link id`, async () => {
    const id = limited === "http" ? "7715810840963796252" : "7715810840963796253";
    const short = `https://vm.tiktok.com/LIMIT${limited}/`;
    const calls: string[] = [];
    mockFetch(async (url, init) => {
      calls.push(url);
      if (url === short) return new Response(null, { status: 302, headers: { Location: full(id) } });
      if (url.includes("tikwm.com/api")) return limited === "http" ? new Response(null, { status: 429, headers: { "Retry-After": "60" } }) : Response.json({ code: -1, msg: "Free API Limit" });
      expect(JSON.parse(String(init?.body)).url).toBe(full(id));
      return Response.json({ title: "resolved", formats: [{ label: "Video", type: "video", ext: "mp4", url: media }] });
    });
    const result = await getTikTokPost(short);
    expect("video" in result && result.video.id).toBe(id);
    expect(calls).toEqual([short, "https://www.tikwm.com/api/", "https://gendownload.com/api/extract"]);
  });
}

it("uses a fresh timeout on each 5xx attempt and respects Retry-After", async () => {
  const signals: (AbortSignal | null | undefined)[] = [];
  mockFetch(async (_url, init) => {
    signals.push(init?.signal);
    if (signals.length < 3) return new Response(null, { status: 503, headers: { "Retry-After": "0" } });
    return Response.json({ code: 0, data: { id: "7715810840963796254", play: media } });
  });
  await getTikwmVideo(full("7715810840963796254"));
  expect(signals.length).toBe(3);
  expect(new Set(signals).size).toBe(3);
  expect(signals.every(signal => signal && !signal.aborted)).toBe(true);
  expect(tikwmRetryDelay(new Response(null, { status: 503, headers: { "Retry-After": "2" } }), 0)).toBe(2000);
  expect(tikwmRetryDelay(new Response(null, { status: 503, headers: { "Retry-After": "60" } }), 0)).toBeNull();
});

it("does not retry non-transient Tikwm errors", async () => {
  let calls = 0;
  mockFetch(async () => { calls++; return new Response(null, { status: 400 }); });
  await expect(getTikwmVideo(full("7715810840963796255"))).rejects.toThrow("could not retrieve");
  expect(calls).toBe(1);
});

const publicHtml = (id: string) => `<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__">${JSON.stringify({ __DEFAULT_SCOPE__: { "webapp.video-detail": { itemInfo: { itemStruct: { id, desc: "Original post", video: { playAddr: media } } } } } })}</script>`;
it("tries independent TikTok public-post extraction after both providers fail", async () => {
  const id = "7715810840963796256";
  const calls: string[] = [];
  mockFetch(async url => {
    calls.push(url);
    if (url.includes("tikwm.com")) return new Response(null, { status: 429 });
    if (url.includes("gendownload.com")) return new Response(null, { status: 422 });
    return new Response(publicHtml(id));
  });
  const result = await getTikTokPost(full(id));
  expect("video" in result && result.video.source).toBe(media);
  expect(calls).toEqual(["https://www.tikwm.com/api/", "https://gendownload.com/api/extract", full(id)]);
});

it("reports failure only after all three resolvers have been attempted", async () => {
  const calls: string[] = [];
  mockFetch(async url => { calls.push(url); return new Response(null, { status: url.includes("tikwm") ? 429 : 403 }); });
  await expect(getTikTokPost(full("7715810840963796257"))).rejects.toThrow("Tikwm, GenDownload and TikTok's public post");
  expect(calls.length).toBe(3);
});

it("rejects a different public-post id and unapproved media hosts", () => {
  expect(() => parsePublicTikTokPost(publicHtml("7715810840963796258"), "7715810840963796259")).toThrow();
  expect(() => parsePublicTikTokPost(publicHtml("7715810840963796258").replace(media, "https://127.0.0.1/video.mp4"), "7715810840963796258")).toThrow();
  expect(canonicalTikTokPost("https://www.tiktok.com/@creator/video/7715810840963796258?x=1")?.url).toBe(full("7715810840963796258"));
});