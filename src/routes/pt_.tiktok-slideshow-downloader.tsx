import { createFileRoute } from "@tanstack/react-router";
import { TikTokDownloader } from "@/components/tiktok-downloader";
import { tiktokHead } from "@/lib/tiktok-head";

export const Route = createFileRoute("/pt_/tiktok-slideshow-downloader")({
  head: () => tiktokHead("pt", "slideshow"),
  component: () => <TikTokDownloader language="pt" mode="slideshow" />,
});
