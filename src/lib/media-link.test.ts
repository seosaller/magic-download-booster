import { describe, expect, it } from "bun:test";
import { detectDownloaderPlatform, downloaderLinkError } from "./media-link";

const examples = {
  facebook: "https://fb.watch/lMDZjV1O0t/",
  tiktok: "https://vm.tiktok.com/ZM123abc/",
  douyin: "https://v.douyin.com/abc123/",
  twitter: "https://x.com/user/status/1234567890123456789",
  threads: "https://www.threads.com/share/GiR_Jpr1K",
} as const;

describe("route-independent video link detection", () => {
  it("detects every supported platform from its URL", () => {
    for (const [platform, url] of Object.entries(examples)) expect(detectDownloaderPlatform(url)).toBe(platform);
  });
  it("trims clipboard whitespace without contacting a provider", () => {
    expect(detectDownloaderPlatform(`  ${examples.threads}\n`)).toBe("threads");
  });
  it("keeps platform-specific errors for malformed supported-host links", () => {
    expect(downloaderLinkError("https://www.tiktok.com/@name/live")).toContain("Profiles and LIVE links are unsupported");
    expect(downloaderLinkError("https://www.threads.com/@user")).toContain("Threads");
  });
  it("rejects unsupported, deceptive and incomplete links", () => {
    for (const url of ["", "not a link", "https://youtube.com/watch?v=123", "https://x.com.evil.example/user/status/1234", "https://user:pass@x.com/user/status/1234"]) {
      expect(detectDownloaderPlatform(url)).toBeNull();
      expect(downloaderLinkError(url)).not.toBe("");
    }
  });
});
