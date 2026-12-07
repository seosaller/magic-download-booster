import { createFileRoute } from "@tanstack/react-router";
import { TikTokDownloader } from "@/components/tiktok-downloader";
import { tiktokHead } from "@/lib/tiktok-head";

export const Route = createFileRoute("/id_/tiktok-slideshow-downloader")({
  head: () => tiktokHead("id", "slideshow"),
  component: () => <TikTokDownloader language="id" mode="slideshow" />,
});
