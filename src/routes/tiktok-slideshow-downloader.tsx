import { createFileRoute } from "@tanstack/react-router";
import { TikTokDownloader } from "@/components/tiktok-downloader";
import { tiktokHead } from "@/lib/tiktok-head";

export const Route = createFileRoute("/tiktok-slideshow-downloader")({
  head: () => tiktokHead("vi", "slideshow"),
  component: () => <TikTokDownloader language="vi" mode="slideshow" />,
});
