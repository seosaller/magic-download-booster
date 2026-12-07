import { createFileRoute } from "@tanstack/react-router";
import { TikTokDownloader } from "@/components/tiktok-downloader";
import { tiktokHead } from "@/lib/tiktok-head";

export const Route = createFileRoute("/en_/tiktok-slideshow-downloader")({
  head: () => tiktokHead("en", "slideshow"),
  component: () => <TikTokDownloader language="en" mode="slideshow" />,
});
