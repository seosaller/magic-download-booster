import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { tiktokLinkSchema } from "./tiktok";

export const resolveTikTokLink = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ url: tiktokLinkSchema }).parse(input))
  .handler(async ({ data }) => {
    const { resolveTikTokCanonical } = await import("./tiktok.server");
    return await resolveTikTokCanonical(data.url);
  });

export const fetchTikTok = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ url: tiktokLinkSchema }).parse(input))
  .handler(async ({ data }) => {
    try {
      const { getTikTokPost } = await import("./tiktok.server");
      return { ok: true as const, post: await getTikTokPost(data.url) };
    } catch (error) {
      return { ok: false as const, error: error instanceof Error && error.name !== "TimeoutError" ? error.message : "TikTok took too long to respond. Please try again." };
    }
  });
