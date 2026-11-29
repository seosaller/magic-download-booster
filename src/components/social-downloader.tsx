import { DownloaderPage } from "@/components/downloader-page";
import { SocialContent } from "@/components/social-content";
import { socialCopy, type SocialPlatform } from "@/lib/social";
import type { Language } from "@/lib/i18n";

export function SocialDownloader({ language, platform }: { language: Language; platform: SocialPlatform }) {
  const text = socialCopy(language, platform);
  return <DownloaderPage language={language} title={text.title} intro={text.intro} placeholder={text.placeholder}>
    <section className="download-content mx-auto max-w-3xl py-8 sm:py-10 lg:py-16">
      <p className="text-center text-sm leading-6 text-muted-foreground">{text.note}</p>
    </section>
    <SocialContent language={language} platform={platform} />
  </DownloaderPage>;
}
