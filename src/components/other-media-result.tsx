import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Download, LoaderCircle, Music2 } from "lucide-react";
import { DownloadButton } from "@/components/download-button";
import { Button } from "@/components/ui/button";
import { startMp3, renderStatus } from "@/lib/render.functions";
import { copy, type Language } from "@/lib/i18n";
import { tiktokCopy, type TikTokVideo } from "@/lib/tiktok";
import { TikTokSlideshowResult } from "./tiktok-slideshow-result";
import { socialCopy } from "@/lib/social";
import type { NonFacebookResolution } from "@/lib/media-resolver";

function sizeLabel(bytes: number) { return bytes > 0 ? ` · ${(bytes / 1e6).toFixed(1)} MB` : ""; }

export function OtherMediaResult({ resolution, language }: { resolution: NonFacebookResolution; language: Language }) {
  if (resolution.platform === "tiktok") {
    const post = resolution.video;
    return "photos" in post
      ? <TikTokSlideshowResult key={post.id} slideshow={post} language={language} />
      : <TikTokResult video={post} language={language} />;
  }
  return <SocialResult resolution={resolution} language={language} />;
}

function TikTokResult({ video, language }: { video: TikTokVideo; language: Language }) {
  const t = copy[language];
  const text = tiktokCopy[language];
  const convertMp3 = useServerFn(startMp3);
  const checkMp3 = useServerFn(renderStatus);
  const [mp3, setMp3] = useState<{ status: "idle" | "working" | "done" | "error"; progress?: number; url?: string; size?: number; error?: string }>({ status: "idle" });
  const version = useRef(0);
  useEffect(() => { version.current++; setMp3({ status: "idle" }); return () => { version.current++; }; }, [video.id]);

  async function processMp3() {
    if (mp3.status === "working") return;
    const current = ++version.current;
    setMp3({ status: "working", progress: 0 });
    try {
      const job = await convertMp3({ data: { tiktokId: video.id, ...(video.source ? { source: video.source } : {}), bitrate: 320 } });
      if (current !== version.current) return;
      if (!job.ok || !job.jobId) throw new Error(job.error || "Unable to start MP3 conversion.");
      for (let attempt = 0; attempt < 100; attempt++) {
        await new Promise(resolve => setTimeout(resolve, attempt < 10 ? 1500 : 2500));
        if (current !== version.current) return;
        const result = await checkMp3({ data: { jobId: job.jobId } });
        if (current !== version.current) return;
        if (result.status === "error") throw new Error(result.error || "MP3 conversion failed.");
        if (result.status === "finished" && result.url) { setMp3({ status: "done", url: result.url, size: result.size || 0 }); return; }
        setMp3({ status: "working", progress: result.progress });
      }
      throw new Error("MP3 conversion took too long. Please try again.");
    } catch (error) {
      if (current === version.current) setMp3({ status: "error", error: error instanceof Error ? error.message : "Unable to convert MP3. Please try again." });
    }
  }

  const options = [{ variant: "video", label: text.video, size: video.size }, ...(video.watermark ? [{ variant: "watermark", label: text.watermark, size: video.watermarkSize }] : [])];
  return <div className="grid min-w-0 grid-cols-[56px_minmax(0,1fr)] items-start gap-x-3 gap-y-4 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-5">
    <PreviewThumbnail source={video.cover} fallback={`/api/public/tiktok-download?id=${video.id}&variant=thumbnail`} alt={t.thumbnail} />
    <div className="min-w-0 max-lg:contents">
      <div className="col-start-2 min-w-0 lg:mb-3"><h2 className="line-clamp-2 break-words text-sm font-semibold leading-5 lg:text-base lg:leading-6">{video.title}</h2>{video.author && <p className="mt-1 break-words text-xs leading-5 text-muted-foreground">{video.author}</p>}</div>
      <div className="col-span-2 flex min-w-0 flex-col gap-2">
        {options.map(option => <div key={option.variant} className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-t border-border py-3 lg:block lg:border-0 lg:py-0">
          <span className="min-w-0 break-words text-sm leading-6 lg:hidden">{option.label}{sizeLabel(option.size)}</span>
          <DownloadButton language={language} href={`/api/public/tiktok-download?id=${video.id}&variant=${option.variant}`} className="h-auto shrink-0 px-4 py-2 transition active:scale-[0.96] active:brightness-90 lg:w-full lg:whitespace-normal lg:py-3"><span className="lg:hidden">{t.download}</span><span className="hidden lg:inline">{option.label}{sizeLabel(option.size)}</span></DownloadButton>
        </div>)}
        {mp3.status === "done" && mp3.url ? <DownloadButton language={language} href={`/api/public/download?type=mp3&name=tiktok-${video.id}&url=${encodeURIComponent(mp3.url)}`} onMp3Retry={() => void processMp3()} variant="success" className="h-auto min-h-11 w-full whitespace-normal py-3 transition active:scale-[0.96]"><Download />{t.download} MP3 · 320 kbps{sizeLabel(mp3.size || 0)}</DownloadButton> : <Button variant="outline" disabled={mp3.status === "working"} onClick={() => void processMp3()} className="h-auto min-h-11 w-full whitespace-normal border-primary py-3 text-primary transition active:scale-[0.96] active:brightness-90">{mp3.status === "working" ? <LoaderCircle className="motion-safe:animate-spin" /> : <Music2 className="shrink-0 text-chart-2 [&_path]:stroke-chart-1 [&_circle]:fill-chart-2/20" />}{mp3.status === "working" ? `${t.mp3Working} · ${mp3.progress || 0}%` : mp3.status === "error" ? t.mp3Retry : `${t.download} MP3 · 320 kbps (${t.render})`}</Button>}
        {mp3.error && <p role="alert" className="break-words text-sm leading-6 text-destructive">{mp3.error}</p>}
      </div>
    </div>
  </div>;
}

function SocialResult({ resolution, language }: { resolution: Exclude<NonFacebookResolution, { platform: "tiktok" }>; language: Language }) {
  const t = copy[language];
  const text = socialCopy(language, resolution.platform);
  const videos = resolution.videos;
  return <>
    {resolution.warning && <p role="status" className="mb-4 text-sm text-muted-foreground">{resolution.warning}</p>}
    {videos.map((video, videoIndex) => <div key={`${video.title}-${videoIndex}`} className={`grid min-w-0 items-start gap-x-3 gap-y-4 ${videoIndex > 0 ? "mt-6" : ""} ${video.thumbnail ? "grid-cols-[56px_minmax(0,1fr)] lg:grid-cols-[220px_minmax(0,1fr)]" : "grid-cols-1"} lg:gap-5`}>
      {video.thumbnail && <PreviewThumbnail source={video.thumbnail} fallback={`/api/public/social-download?type=thumbnail&url=${encodeURIComponent(video.thumbnail)}`} alt={t.thumbnail} />}
      <div className="min-w-0 max-lg:contents">
        <div className="min-w-0 lg:mb-3"><h2 className="line-clamp-2 break-words text-sm font-semibold leading-5 lg:text-base lg:leading-6">{video.title}</h2>{video.author && <p className="mt-1 break-words text-xs leading-5 text-muted-foreground">{video.author}</p>}</div>
        <div className="col-span-full flex min-w-0 flex-col gap-2">
          {video.formats.map((format, index) => (
            <DownloadButton
              key={`${format.url}-${index}`}
              language={language}
              href={`/api/public/social-download?name=${resolution.platform}-video${videos.length > 1 ? `-${videoIndex + 1}` : ""}&url=${encodeURIComponent(format.url)}`}
              className="h-auto min-h-11 w-full whitespace-normal px-4 py-3 transition active:scale-[0.96]"
            >
              <Download />
              <span>{text.video}{videos.length > 1 ? ` ${videoIndex + 1} / ${videos.length}` : ""} · {format.label}{format.size > 0 ? ` · ${(format.size / 1e6).toFixed(1)} MB` : ""}</span>
            </DownloadButton>
          ))}
        </div>
      </div>
    </div>)}
  </>;
}


function PreviewThumbnail({ source, fallback, alt }: { source: string; fallback: string; alt: string }) {
  return (
    <img
      key={source || fallback}
      src={source || fallback}
      referrerPolicy="no-referrer"
      fetchPriority="high"
      decoding="async"
      onError={({ currentTarget }) => {
        if (source && currentTarget.src === source) currentTarget.src = fallback;
      }}
      alt={alt}
      className="h-14 w-14 shrink-0 rounded-lg border border-border bg-muted object-cover lg:h-auto lg:w-full"
    />
  );
}
