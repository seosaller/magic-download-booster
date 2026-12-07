import { useEffect, useRef, useState } from "react";
import { Download, Film, LoaderCircle, Music2 } from "lucide-react";
import { DownloadButton } from "@/components/download-button";
import { Button } from "@/components/ui/button";
import { renderTikTokSlideshow } from "@/lib/browser-video";
import { tiktokSlideMedia, type TikTokSlideshow } from "@/lib/tiktok";
import type { Language } from "@/lib/i18n";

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
      const link = document.createElement("a");
      link.href = output.current;
      link.download = filename;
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

  return (
    <section className="space-y-5">
      <header className="min-w-0">
        <h2 className="line-clamp-2 break-words text-base font-semibold">{slideshow.title}</h2>
        {slideshow.author && <p className="mt-1 text-sm text-muted-foreground">{slideshow.author}</p>}
      </header>
      <div className="grid gap-2 sm:grid-cols-2">
        {video ? (
          <DownloadButton language={language} href={video} filename={filename} className="min-h-11 whitespace-normal">
            <Download />{text.mp4}
          </DownloadButton>
        ) : (
          <Button disabled={progress !== null} onClick={() => void createVideo()} className="min-h-11 whitespace-normal">
            {progress === null ? <Film /> : <LoaderCircle className="animate-spin" />}
            {progress === null ? text.render : `${text.working} · ${progress}%`}
          </Button>
        )}
        {slideshow.audio && (
          <DownloadButton variant="outline" language={language} href={tiktokSlideMedia(slideshow.id, "audio", slideshow.audio)} className="min-h-11 whitespace-normal">
            <Music2 />{text.audio}
          </DownloadButton>
        )}
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div>
        <h3 className="mb-3 text-sm font-semibold">{text.photos} ({slideshow.photos.length})</h3>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {slideshow.photos.map((url, index) => {
            const href = tiktokSlideMedia(slideshow.id, "photo", url, index + 1);
            const title = `${text.photo} ${index + 1}`;
            return (
              <li key={index} className="min-w-0 overflow-hidden rounded-xl border border-border bg-muted/30">
                <img src={href} alt={title} loading={index < 2 ? "eager" : "lazy"} className="aspect-[4/5] w-full bg-muted object-contain" />
                <div className="p-2">
                  <DownloadButton language={language} href={href} variant="outline" className="min-h-10 w-full px-2">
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
