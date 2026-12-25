<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- MP3 jobs refresh Facebook signed sources and upload bounded original audio/playable video bytes to CloudConvert's native conversion task; validate MP3 output bytes in the proxy, never rename media, because URL imports can be blocked by CDN headers.
- High-quality video defaults to lazy-loaded, single-thread browser FFmpeg stream copying with bounded media size and cancellable workers; CloudConvert is an explicit fallback, keeping native resolution and sound without requiring conversion credits for local processing.
- Keep the browser-safe video helper in the downloader's module graph and load FFmpeg only inside its click-driven function; this avoids a late local-module factory lookup after preview updates without running FFmpeg during SSR.
- Keep processing WASM asset pointers in public/wasm, externalize large binaries with lovable-assets, and load pointer URLs only from browser event-driven code; binary source imports break deployment and large repository files exceed commit limits.
- MP3 and video processing keep independent UI states; CloudConvert jobs share the existing status endpoint, while local video outputs use revocable blob URLs so neither blocks direct video downloads.
- Shared header and footer are mounted around the root Outlet; information pages are separate content routes with their own metadata and use the shared InfoPage layout to keep navigation and typography consistent.
- Home-page informational content is isolated in HomeContent so copy and presentation changes do not modify the downloader's processing or conversion states.
- Video and Reels content routes use the shared DownloaderPage with page-specific copy and supporting content, so downloads and conversion behavior stay consistent without duplicated processing logic.
- Completed conversion downloads use the shared success Button variant and semantic success tokens so ready states remain consistent across themes and pages.
- Facebook download choices use visibleDownloadLinks and visibleNativeSources to omit Full HD by label and native dimensions; preserve extraction metadata and shared higher-resolution processing so other downloads remain unchanged.
- Facebook native streams use width and height with inherited DASH MIME types; classify 2K/4K by the short edge, verify muxed dimensions and audio, and preserve all available native quality choices to avoid portrait-height mislabeling.
- Facebook media proxies validate every redirect, return no-store errors instead of cross-origin redirects, and relay failed iframe downloads to the parent page so expired sources do not fail silently or trigger CORS failures.

- Language-specific downloader routes reuse DownloaderPage and shared translation dictionaries; Vietnamese is the unprefixed default, while explicit language routes render the same processing flow without duplication.
- Determine the document language and navigation from the current route, not browser storage, so SSR and language links remain consistent.
- Downloader information layouts share compact reading styles across languages so mobile and tablet spacing and card density stay consistent.
- Validate Facebook links with the shared Zod schema in the browser and server function; restrict page-fetch redirects to approved Facebook hosts to prevent arbitrary outbound requests.
- Every downloader route renders DownloaderPage with its own localized copy and SEO content; detect the platform from the submitted URL and share the existing Facebook, TikTok and GenDownload resolvers/results instead of restricting input to the current route.
- GenDownload is called without credentials as documented; download proxies validate every media redirect against approved public provider/CDN hosts so submitted addresses cannot become arbitrary outbound requests.
- TikTok thumbnails use the validated ID-based proxy; MP3 conversion uploads the bounded complete playable video fetched with TikTok headers to CloudConvert, avoiding CDN import failures while preserving speech and music and reusing shared status polling.
- Start TikTok thumbnails and downloads from validated ID-derived media URLs and resolve again only when those sources fail; reuse browser-resolved playable sources for MP3 and keep the bounded short-lived server cache for required fallbacks.
- Canonicalize TikTok share links through validated official redirects before browser-first Tikwm; use independent request deadlines and immediately switch shared-IP limits to GenDownload, then bounded public-post extraction, so rate limits cannot exhaust a shared retry deadline.
- Keep Bun test files outside the application TypeScript compilation to prevent Bun's fetch declarations from overriding Worker/browser fetch types; run the tests with Bun separately.
- Threads share redirects stay on validated official post/share URLs; public post extraction selects each carousel video's best playable version separately and excludes replies, while GenDownload is a disclosed fallback when the full list cannot be read.
- The site is an installable PWA: public/sw.js caches only the offline shell and built assets and passes /api/, server-function, and dev-module requests straight to the network, so downloads and conversions are never served from cache.
