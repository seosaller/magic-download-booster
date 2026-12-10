import { createFileRoute } from "@tanstack/react-router";
import { InfoPage, infoHead } from "@/components/info-page";

export const Route = createFileRoute("/privacy")({
  head: () => infoHead("Privacy Policy", "How FB Download Hub handles submitted links, conversion requests, browser storage and third-party services."),
  component: Privacy,
});

function Privacy() {
  return <InfoPage title="Privacy Policy" intro="This policy describes the information used when you process a link or download a file through FB Download Hub.">
    <section><h2>Links and download requests</h2><p>The Facebook link you submit is sent to our service to retrieve public video information and available media. Download requests include the media URL and file format so the file can be delivered to your device. Do not submit private information or links you do not have permission to use.</p></section>
    <section><h2>Audio and video conversions</h2><p>Free high-quality video processing combines media in your browser after retrieving the source streams through our download service. It does not send a conversion job to CloudConvert. MP3 conversion runs on your device using media fetched through our download service. The optional CloudConvert video fallback shares source media URLs and conversion instructions with CloudConvert. Its own privacy policy and retention practices apply to that processing.</p></section>
    <section><h2>Your optional API key</h2><p>If you save your own CloudConvert API key, it is stored in your browser’s local storage. It is also sent to our service when you start a conversion or check its status, so the request can be authenticated with CloudConvert. Never share your key publicly. To remove it, clear this site’s stored data in your browser settings.</p></section>
    <section><h2>Technical information</h2><p>Hosting and connected services may process technical information such as IP addresses, request details and error diagnostics to operate the service and investigate failures. Do not include passwords or sensitive personal information in submitted links.</p></section>
    <section><h2>TikTok downloads</h2><p>Public TikTok links are sent to the Tikwm service to retrieve video information and available files, including a direct request from your browser when needed. This shares the link, including its video ID and any username, with the service processing it. Files are retrieved from TikTok media servers or Tikwm. Your browser converts the playable video to MP3 to retain speech and music. We do not request your TikTok password or access to private videos. These services’ own terms and privacy practices apply; their retention practices have not been independently verified.</p></section>
    <section><h2>GenDownload and additional platforms</h2><p>Public Douyin, Twitter/X and Threads links are sent to GenDownload to retrieve available video files. GenDownload may also process Facebook and TikTok links when the original service cannot retrieve them. This shares the submitted public link and its post identifiers with GenDownload. Downloads come from GenDownload or the platform’s media servers. We do not request social account passwords or access private posts. GenDownload’s own terms and privacy practices apply; its availability and retention practices have not been independently verified.</p></section>
    <section><h2>Third-party websites</h2><p>Facebook, TikTok, Tikwm and CloudConvert operate independently from this site. Visiting their websites or using their services is subject to their own terms and privacy policies.</p></section>
    <section><h2>Changes and questions</h2><p>This policy may be updated when the service changes. Please review it before using the service. See our Contact page for the current availability of privacy support.</p></section>
  </InfoPage>;
}
