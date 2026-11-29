# Cross-platform and download-latency verification

Date: 2026-11-29 (preview at localhost:8080; not published)

## Source identity
`project_urls--get_urls` reported both `published_url` and `primary_url` as `https://magic-download-booster.lovable.app`, confirming that this checkout is the requested source project.

## Critical-path changes
- Every one of the 26 Facebook, Reels, TikTok, Douyin, Twitter/X and Threads route wrappers now reaches the same `DownloaderPage`. `detectDownloaderPlatform` selects the resolver from the submitted URL; the current route, heading, localized body and metadata do not change.
- Existing host-specific Zod validation and media redirect allowlists remain in force. Unsupported/deceptive URLs are rejected before provider calls. Request versions prevent stale responses from replacing newer state.
- Facebook fetches the original and watch representations concurrently, uses mobile/other variants only when needed, applies a 15-second page timeout, and no longer blocks results on HEAD requests for optional file sizes.
- TikTok uses the visitor's browser lookup first and retains the server/GenDownload fallbacks. The server retry chain is bounded to three attempts. ID-derived media downloads start immediately and re-resolve only after failure. Browser-resolved playable sources are reused for MP3 conversion.
- Fresh Facebook audio sources are reused for 60 seconds; older signed sources are refreshed before conversion.
- Top-level browser downloads use native attachment streaming. The hidden-frame error relay remains only for embedded previews. Conversion paths still perform real MP3 encoding or video/audio muxing.
- Browser muxing starts the engine and bounded video/audio reads concurrently. Complete inputs are still required by FFmpeg; direct downloads never wait for client blobs.
- MP4 and compatible MP3 responses preserve content type, attachment filename and byte-range headers. A non-zero MP3 range bypasses signature sniffing only for a genuine `206` partial response; ignored ranges still require MP3 validation.

## Real browser/media evidence
| Check | Result |
| --- | --- |
| Facebook share URL on `/en/tiktok-downloader`, desktop 1280px | Results in **1.14 s**. HD MP4 downloaded in **2.55 s**: **17,063,871 bytes**, H.264 720×1080 with AAC, 133.779 s. Route and TikTok SEO content retained. |
| TikTok URL on `/en/threads-downloader`, Chromium phone 390px | Results in **6.73 s**; no overflow or page errors. |
| Same mixed route, Android Chrome emulation 412px | Results in **5.98 s**. Real MP3 ready in **3.47 s**, downloaded in **3.62 s** total: **422,366 bytes**, MP3, 44.1 kHz stereo, 10.495 s, format bit rate 321,955 bits/s. Complete decode exited 0. |
| Same mixed route, WebKit with iPhone viewport/UA 390px | Results in **3.82 s**. Native MP4 downloaded in **2.42 s**: **2,953,029 bytes**, H.264 576×1024 with AAC. Route retained. |
| Threads share URL on `/en/facebook-reels-downloader`, tablet 768px | Results in **2.51 s**. Range request returned `206` in **1.16 s**, `video/mp4`, attachment filename, 65,536-byte chunk of a 14,406,825-byte MP4. |
| Douyin modal URL on `/en/twitter-downloader`, phone 390px | Results in **8.72 s**. Stream returned `200 video/mp4`; first 65,536 bytes arrived in **9.59 s**. Provider ignored the requested range, so resume is not claimed for this path. |
| Facebook 1216p source on `/en/douyin-downloader`, tablet 768px | Browser processing completed in **3.51 s**; file saved in **4.47 s** total. **32,718,021 bytes**, AV1 **1216×1824** with AAC, 133.803 s. Complete audio/video decode exited 0. |
| Invalid TikTok LIVE URL on `/en/douyin-downloader`, WebKit phone | Specific actionable error shown, route retained, no horizontal overflow, no provider result. |
| Direct TikTok byte range | `206` in **0.72 s**, correct MP4 type/filename, `content-range: bytes 0-65535/2953029`. |

An earlier 108.78-second Facebook browser attempt was discarded: source edits triggered a preview reload during that request. The unchanged rerun above is the valid measurement. No controlled pre-change timing baseline was captured, so these are measured post-change timings plus confirmed removal of serial lookups/HEAD probes, not a claimed percentage improvement.

## Automated checks
- `oj typecheck -b --noEmit`: passed.
- Final full Bun suite: **65 passed, 0 failed**, 187 assertions across 17 files.
- Preview harness latest entry: `build OK`.
- Screenshots inspected for phone, tablet and desktop result layouts; green converted/ready buttons and actual sizes were visible.

## Unverified or provider-limited behavior
- A successful live Twitter/X download remains unverified because the existing provider has not returned a working source for prior public examples.
- The supplied Facebook video exposes 1216p and 1080p, not genuine 2K; no live 2K success is claimed. Controlled 2K coverage remains in the existing regression evidence.
- The supplied Threads post contains one video. Multi-video extraction has parser regression coverage, but this run did not verify a real multi-video post.
- WebKit and mobile Chromium emulation passed; no physical iPhone/iPad Safari or Android device was available.
- All 26 routes share the tested implementation, but each route was not individually exercised with every provider in this run.
- The published site was not changed. These results apply to the preview source until the user publishes it.
