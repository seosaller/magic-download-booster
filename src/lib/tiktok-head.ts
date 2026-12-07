import { tiktokCopy, tiktokPaths, tiktokSlideshowPaths, tiktokToolCopy } from "./tiktok";
import { languages, type Language } from "./i18n";
import { tiktokGuide } from "./tiktok-guide";

const origin = "https://magic-download-booster.lovable.app";

export function tiktokHead(language: Language, mode?: "slideshow") {
  const slideshow = mode === "slideshow";
  const paths = slideshow ? tiktokSlideshowPaths : tiktokPaths;
  const name = slideshow ? tiktokToolCopy[language].slideshow.title : tiktokCopy[language].title;
  const description = slideshow ? tiktokToolCopy[language].slideshow.intro : tiktokGuide[language].description;
  const { faqs } = tiktokGuide[language];
  const title = `${name} — Download Hub`;
  const url = origin + paths[language];
  return {
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { property: "og:url", content: url },
      { name: "twitter:card", content: "summary" },
      { "script:ld+json": {
        "@context": "https://schema.org",
        "@graph": [
          { "@type": "WebSite", "@id": origin + "/#website", url: origin + "/", name: "Download Hub" },
          { "@type": "WebPage", "@id": url + "#webpage", url, name, description, inLanguage: language, isPartOf: { "@id": origin + "/#website" }, breadcrumb: { "@id": url + "#breadcrumb" } },
          { "@type": "BreadcrumbList", "@id": url + "#breadcrumb", itemListElement: [
            { "@type": "ListItem", position: 1, name: "Download Hub", item: origin + (language === "vi" ? "/" : "/" + language) },
            { "@type": "ListItem", position: 2, name, item: url },
          ] },
          { "@type": "FAQPage", "@id": url + "#faq", inLanguage: language, isPartOf: { "@id": url + "#webpage" }, mainEntity: faqs.map(([question, answer]) => ({
            "@type": "Question", name: question, acceptedAnswer: { "@type": "Answer", text: answer },
          })) },
        ],
      } },
    ],
    links: [
      { rel: "canonical", href: url },
      ...languages.map(code => ({ rel: "alternate", hrefLang: code, href: origin + paths[code] })),
      { rel: "alternate", hrefLang: "x-default", href: origin + paths.vi },
    ],
  };
}
