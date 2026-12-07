import { useEffect, useState } from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { DownloaderPage } from "@/components/downloader-page";
import { tiktokCopy, tiktokSlideshowPaths, tiktokToolCopy } from "@/lib/tiktok";
import { languagePaths, copy, type Language } from "@/lib/i18n";
import { Film, Images, Music2, CircleHelp } from "lucide-react";
import { tiktokGuide } from "@/lib/tiktok-guide";

export function TikTokDownloader({ language, mode }: { language: Language; mode?: "slideshow" }) {
  const text = tiktokCopy[language];
  const guide = tiktokGuide[language];
  const formatCards = [
    { icon: Film, title: text.title },
    { icon: Images, title: tiktokToolCopy[language].slideshow.title },
    { icon: Music2, title: tiktokToolCopy[language].mp3.title },
  ];
  const navigate = useNavigate();
  const hash = useRouterState({ select: state => state.location.hash });
  const [legacyTool, setLegacyTool] = useState<"slideshow" | "mp3" | null>(null);
  useEffect(() => {
    if (!mode && hash === "slideshow") {
      void navigate({ to: tiktokSlideshowPaths[language], replace: true });
    }
    setLegacyTool(hash === "slideshow" || hash === "mp3" ? hash : null);
  }, [hash, language, mode, navigate]);
  const tool = mode ?? legacyTool;
  const heading = tool ? tiktokToolCopy[language][tool] : text;
  return <div className="relative">
    <span id="slideshow" className="absolute top-0" />
    <span id="mp3" className="absolute top-0" />
    <DownloaderPage language={language} title={heading.title} intro={heading.intro} placeholder={text.placeholder}>
    <div className="download-content mx-auto max-w-5xl">
      <section className="py-8 sm:py-10 lg:py-16">
        <h2 className="text-center text-2xl font-bold">{text.how}</h2>
        <ol className="mt-5 grid grid-cols-1 gap-3 min-[400px]:grid-cols-2 lg:mt-6 lg:grid-cols-4 lg:gap-4">
          {text.steps.map((step, index) => <li key={step} className="grid min-w-0 grid-cols-[32px_minmax(0,1fr)] items-center gap-3 rounded-lg bg-muted p-3 sm:p-4 lg:block">
            <div className="flex shrink-0 flex-col items-center gap-1 lg:mb-2 lg:flex-row lg:justify-between"><span className="text-2xl">{["🎬", "🔗", "📋", "📥"][index]}</span><span className="text-xs text-muted-foreground">0{index + 1}</span></div>
            <h3 className="min-w-0 break-words text-sm font-semibold leading-5">{step}</h3>
          </li>)}
        </ol>
        <p className="mt-5 text-center text-sm leading-6 text-muted-foreground lg:mt-6">{text.note}</p>
      </section>
      <section className="border-t py-8 sm:py-10" aria-labelledby="tiktok-formats">
        <h2 id="tiktok-formats" className="text-2xl font-bold">{guide.formats}</h2>
        <div className="mt-5 grid gap-3 md:grid-cols-3">
          {formatCards.map(({ icon: Icon, title }, index) => (
            <article key={title} className="rounded-xl border p-4 sm:p-5">
              <Icon aria-hidden="true" className="mb-3 size-5 text-primary" />
              <h3 className="font-semibold">{title}</h3>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">{guide.cards[index]}</p>
            </article>
          ))}
        </div>
      </section>
      <section className="rounded-xl bg-muted p-4 sm:p-6" aria-labelledby="tiktok-troubleshooting">
        <h2 id="tiktok-troubleshooting" className="flex items-start gap-2 text-lg font-bold">
          <CircleHelp aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />{guide.troubleshooting}
        </h2>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">{guide.tip}</p>
      </section>
      <section id="faq" className="py-8 sm:py-10">
        <h2 className="mb-4 text-2xl font-bold">{text.faq}</h2>
        {guide.faqs.map(([question, answer]) => (
          <details key={question} className="border-b">
            <summary className="cursor-pointer py-3 font-semibold">{question}</summary>
            <p className="pb-3 text-sm leading-6 text-muted-foreground">{answer}</p>
          </details>
        ))}
      </section>
      <section className="border-t pb-8 pt-5">
        <h2 className="text-lg font-bold">{guide.related}</h2>
        <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
          <li><Link className="text-primary underline" to={languagePaths[language].home}>{copy[language].videoTitle}</Link></li>
          <li><Link className="text-primary underline" to={languagePaths[language].reels}>{copy[language].reelsTitle}</Link></li>
        </ul>
      </section>
    </div>
    </DownloaderPage>
  </div>;
}
