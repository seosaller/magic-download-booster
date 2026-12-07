import { useEffect, useState } from "react";
import { useRouterState } from "@tanstack/react-router";
import { DownloaderPage } from "@/components/downloader-page";
import { tiktokCopy, tiktokToolCopy } from "@/lib/tiktok";
import type { Language } from "@/lib/i18n";

export function TikTokDownloader({ language }: { language: Language }) {
  const text = tiktokCopy[language];
  const hash = useRouterState({ select: state => state.location.hash });
  const [tool, setTool] = useState<"slideshow" | "mp3" | null>(null);
  useEffect(() => {
    setTool(hash === "slideshow" || hash === "mp3" ? hash : null);
  }, [hash]);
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
      <section className="pb-10">
        <h2 className="text-center text-xl font-bold">💬 {text.faq}</h2>
        <details className="mt-5"><summary className="cursor-pointer py-3 font-semibold">{text.question}</summary><p className="pb-3 text-sm leading-6 text-muted-foreground">{text.answer}</p></details>
      </section>
    </div>
    </DownloaderPage>
  </div>;
}
