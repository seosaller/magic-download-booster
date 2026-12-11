import { afterEach, expect, it } from "bun:test";
import { getTikwmVideo as getTikTokVideo } from "./tiktok.server";

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });

it("does not retry the shared Tikwm IP after a provider limit", async () => {
  let calls = 0;
  globalThis.fetch = Object.assign(async () => {
    calls++;
    return Response.json({ code: -1, msg: "Free Api Limit: 1 request/second." });
  }, { preconnect: originalFetch.preconnect });
  await expect(getTikTokVideo("https://www.tiktok.com/@aliyar.6516/video/7696938240703483157?is_from_webapp=1&sender_device=pc")).rejects.toThrow("rate limit");
  expect(calls).toBe(1);
});
