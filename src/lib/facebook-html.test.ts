import { expect, test } from "bun:test";
import { MAX_PRIVATE_SOURCE_CHARS, parseFacebookHtml, parsePrivateFacebookHtml } from "./facebook-html";

const hd = "https://video.xx.fbcdn.net/v/hd.mp4";
const sd = "https://video.xx.fbcdn.net/v/sd.mp4";

function page(body: string, title = "Private clip") {
  return `<html><head><meta property="og:title" content="${title}"><meta property="og:image" content="https://scontent.xx.fbcdn.net/t.jpg"><title>${title}</title></head><body>${body}</body></html>`;
}

test("extracts HD and SD links from pasted Facebook page source", () => {
  const parsed = parsePrivateFacebookHtml(
    page(`<script>{"browser_native_hd_url":"${hd}","browser_native_sd_url":"${sd}"}</script>`),
    "missing",
  );
  expect(parsed.ok).toBe(true);
  expect(parsed.links.map(link => link.quality)).toEqual(["HD", "SD"]);
  expect(parsed.title).toBe("Private clip");
});

test("invalid numeric HTML entities do not crash extraction", () => {
  const html = page(
    `<script>{"browser_native_hd_url":"${hd}","browser_native_sd_url":"${sd}"}</script>`,
    "Clip &#x110000; &#99999999; &#xFFFFFFFF;",
  );
  const parsed = parsePrivateFacebookHtml(html, "missing");
  expect(parsed.ok).toBe(true);
  expect(parsed.links).toHaveLength(2);
  expect(parsed.title).toContain("Clip");
  expect(() => parseFacebookHtml(html)).not.toThrow();
});

test("valid numeric entities in titles still decode", () => {
  const parsed = parsePrivateFacebookHtml(
    page(`<script>{"playable_url":"${sd}"}</script>`, "Owner&#39;s clip"),
    "missing",
  );
  expect(parsed.ok).toBe(true);
  expect(parsed.title).toBe("Owner's clip");
});

test("large page source with video markers still extracts links", () => {
  const html = page(`<script>{"playable_url_quality_hd":"${hd}","playable_url":"${sd}"}</script><script>${"x".repeat(250_000)}</script>`);
  const started = performance.now();
  const parsed = parsePrivateFacebookHtml(html, "missing");
  expect(performance.now() - started).toBeLessThan(500);
  expect(parsed.ok).toBe(true);
  expect(parsed.links.map(link => link.url)).toEqual([hd, sd]);
});

test("truncated source with unclosed script tags fails quickly instead of freezing", () => {
  const html = (`<html><head><title>Bad</title>` + "<script>foo".repeat(20_000) + ` "playable_url":"${sd}"`).padEnd(250_000, "y");
  const started = performance.now();
  const parsed = parsePrivateFacebookHtml(html, "missing");
  expect(performance.now() - started).toBeLessThan(500);
  expect(parsed.ok).toBe(true);
  expect(parsed.links[0]?.url).toBe(sd);
});

test("escaped view-source HTML can still be parsed", () => {
  const raw = page(`<script>{"browser_native_hd_url":"${hd}","browser_native_sd_url":"${sd}"}</script>`);
  const escaped = raw.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const parsed = parsePrivateFacebookHtml(escaped, "missing");
  expect(parsed.ok).toBe(true);
  expect(parsed.links).toHaveLength(2);
});

test("oversized source returns a clear error instead of throwing", () => {
  const parsed = parsePrivateFacebookHtml("x".repeat(MAX_PRIVATE_SOURCE_CHARS + 1), "missing", "too large");
  expect(parsed).toEqual({ ok: false, links: [], error: "too large" });
});

test("empty or malformed source returns the not-found message", () => {
  expect(parsePrivateFacebookHtml("   ", "missing").error).toBe("missing");
  expect(parsePrivateFacebookHtml("<html><body>no video</body></html>", "missing")).toEqual({
    ok: false,
    links: [],
    error: "missing",
  });
});

test("later DASH manifests are still extracted after many playable_url markers", () => {
  const xml = '<MPD><AdaptationSet mimeType="video/mp4"><Representation width="1280" height="720" bandwidth="100"><BaseURL>https://video.xx.fbcdn.net/v</BaseURL></Representation></AdaptationSet><AdaptationSet mimeType="audio/mp4"><Representation bandwidth="64000"><BaseURL>https://video.xx.fbcdn.net/a</BaseURL></Representation></AdaptationSet></MPD>';
  const noise = Array.from({ length: 12 }, (_, i) => `"playable_url":"https://video.xx.fbcdn.net/noise-${i}.mp4"`).join(",");
  const html = page(`<script>{${noise}}</script><script>${"x".repeat(220_000)}</script><script>${JSON.stringify({ dash_manifest: xml })}</script>`);
  const parsed = parsePrivateFacebookHtml(html, "missing");
  expect(parsed.ok).toBe(true);
  expect(parsed.sources?.[0]?.video).toBe("https://video.xx.fbcdn.net/v");
});

test("DASH manifests in page source still produce native streams", () => {
  const xml = '<MPD><AdaptationSet mimeType="video/mp4"><Representation width="1280" height="720" bandwidth="100"><BaseURL>https://video.xx.fbcdn.net/v</BaseURL></Representation></AdaptationSet><AdaptationSet mimeType="audio/mp4"><Representation bandwidth="64000"><BaseURL>https://video.xx.fbcdn.net/a</BaseURL></Representation></AdaptationSet></MPD>';
  const parsed = parsePrivateFacebookHtml(page(`<script>${JSON.stringify({ dash_manifest: xml })}</script>`), "missing");
  expect(parsed.ok).toBe(true);
  expect(parsed.sources?.[0]?.video).toBe("https://video.xx.fbcdn.net/v");
  expect(parsed.sources?.[0]?.audio).toBe("https://video.xx.fbcdn.net/a");
});
