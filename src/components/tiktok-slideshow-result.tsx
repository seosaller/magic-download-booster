import { useEffect, useRef, useState } from "react";
import { Download, Film, LoaderCircle, Music2, Share2 } from "lucide-react";
import { DownloadButton } from "@/components/download-button";
import { Button } from "@/components/ui/button";
import { renderTikTokSlideshow } from "@/lib/browser-video";
import { tiktokSlideMedia, type TikTokSlideshow } from "@/lib/tiktok";
import type { Language } from "@/lib/i18n";

const shareLabels = {
  en: "Share or save MP4",
  vi: "Chia sẻ hoặc lưu MP4",
  pt: "Compartilhar ou salvar MP4",
  id: "Bagikan atau simpan MP4",
};

const labels = {
  en: { photos: "Slideshow photos", photo: "Photo", audio: "Download original audio", render: "Create MP4 slideshow", mp4: "Download MP4 slideshow", working: "Creating MP4", failure: "Unable to create the MP4. Try processing the link again." },
  vi: { photos: "Ảnh trình chiếu", photo: "Ảnh", audio: "Tải âm thanh gốc", render: "Tạo trình chiếu MP4", mp4: "Tải trình chiếu MP4", working: "Đang tạo MP4", failure: "Không thể tạo MP4. Hãy thử xử lý lại liên kết." },
  pt: { photos: "Fotos da apresentação", photo: "Foto", audio: "Baixar áudio original", render: "Criar apresentação em MP4", mp4: "Baixar apresentação em MP4", working: "Criando MP4", failure: "Não foi possível criar o MP4. Processe o link novamente." },
  id: { photos: "Foto slideshow", photo: "Foto", audio: "Unduh audio asli", render: "Buat slideshow MP4", mp4: "Unduh slideshow MP4", working: "Membuat MP4", failure: "MP4 tidak dapat dibuat. Coba proses ulang tautan." },
};

export function TikTokSlideshowResult({ slideshow, language }: { slideshow: TikTokSlideshow; language: Language }) {
  const text = labels[language];
  const filename = `tiktok-${slideshow.id}-slideshow.mp4`;
  const [progress, setProgress] = useState<number | null>(null);
  const [video, setVideo] = useState("");
  const [error, setError] = useState("");
  const [shareFile, setShareFile] = useState<File | null>(null);
  const output = useRef("");
  const running = useRef<AbortController | null>(null);
  useEffect(() => () => {
    running.current?.abort();
    if (output.current) URL.revokeObjectURL(output.current);
  }, []);

  async function createVideo() {
    if (running.current) return;
    const controller = new AbortController();
    running.current = controller;
    setError("");
    setProgress(0);
    try {
      const file = await renderTikTokSlideshow(slideshow, controller.signal, setProgress);
      if (controller.signal.aborted) return;
      output.current = URL.createObjectURL(file);
      setVideo(output.current);
      const nativeShare = navigator;
      if (typeof nativeShare.share === "function" && typeof nativeShare.canShare === "function") {
        const mp4 = new File([file], filename, { type: "video/mp4" });
        if (nativeShare.canShare({ files: [mp4] })) setShareFile(mp4);
      }
      const link = document.createElement("a");
      link.href = output.current;
      link.download = filename;
      link.hidden = true;
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch {
      if (!controller.signal.aborted) setError(text.failure);
    } finally {
      running.current = null;
      if (!controller.signal.aborted) setProgress(null);
    }
  }

  async function shareVideo() {
    if (!shareFile) return;
    try {
      await navigator.share({ files: [shareFile] });
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) setShareFile(null);
    }
  }

  return (
    <section className="space-y-5">
      <header className="min-w-0">
        <h2 className="line-clamp-2 break-words text-base font-semibold">{slideshow.title}</h2>
        {slideshow.author && <p className="mt-1 text-sm text-muted-foreground">{slideshow.author}</p>}
      </header>
      <div className="grid min-w-0 gap-2 sm:grid-cols-2">
        {video ? (
          <DownloadButton language={language} href={video} filename={filename} className="h-auto min-h-11 min-w-0 w-full whitespace-normal break-words py-2.5 text-center">
            <Download />{text.mp4}
          </DownloadButton>
        ) : (
          <Button disabled={progress !== null} onClick={() => void createVideo()} className="h-auto min-h-11 min-w-0 w-full whitespace-normal break-words py-2.5 text-center">
            {progress === null ? <Film /> : <LoaderCircle className="animate-spin" />}
            {progress === null ? text.render : `${text.working} · ${progress}%`}
          </Button>
        )}
        {shareFile && (
          <Button variant="outline" onClick={() => void shareVideo()} className="h-auto min-h-11 min-w-0 w-full whitespace-normal py-2.5 text-center">
            <Share2 />{shareLabels[language]}
          </Button>
        )}
        {slideshow.audio && (
          <DownloadButton variant="outline" language={language} href={tiktokSlideMedia(slideshow.id, "audio", slideshow.audio)} className="h-auto min-h-11 min-w-0 w-full whitespace-normal break-words py-2.5 text-center">
            <Music2 />{text.audio}
          </DownloadButton>
        )}
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div>
        <h3 className="mb-3 text-sm font-semibold">{text.photos} ({slideshow.photos.length})</h3>
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 lg:grid-cols-4">
          {slideshow.photos.map((url, index) => {
            const href = tiktokSlideMedia(slideshow.id, "photo", url, index + 1);
            const title = `${text.photo} ${index + 1}`;
            return (
              <li key={index} className="min-w-0 overflow-hidden rounded-xl border border-border bg-muted/30">
                <img src={href} alt={title} loading={index < 2 ? "eager" : "lazy"} className="aspect-[4/5] w-full bg-muted object-contain" />
                <div className="p-2">
                  <DownloadButton language={language} href={href} variant="outline" className="h-auto min-h-11 w-full whitespace-normal px-2 py-2 text-center">
                    <Download />{title}
                  </DownloadButton>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
