import { z } from "zod";

export const tiktokLinkSchema = z.string().trim().max(4096).superRefine((value, context) => {
  let url: URL;
  try { url = new URL(value); } catch { context.addIssue({ code: "custom", message: "Please paste a complete TikTok post link starting with https://." }); return; }
  if (url.protocol !== "https:" || url.username || url.password || url.port || /\s/.test(value) || !["tiktok.com", "www.tiktok.com", "m.tiktok.com", "vm.tiktok.com", "vt.tiktok.com"].includes(url.hostname)) {
    context.addIssue({ code: "custom", message: "Only secure TikTok post links are supported. Copy the link from TikTok's Share menu." }); return;
  }
  const short = ["vm.tiktok.com", "vt.tiktok.com"].includes(url.hostname) && /^\/[a-zA-Z0-9]+\/?$/.test(url.pathname);
  if (!short && !/^\/@[^/]+\/(?:video|photo)\/\d+\/?$/.test(url.pathname) && !/^\/t\/[a-zA-Z0-9]+\/?$/.test(url.pathname)) context.addIssue({ code: "custom", message: "Use a public TikTok video or photo post link. Profiles and LIVE links are unsupported." });
});
export function tiktokLinkError(value: string) {
  const parsed = tiktokLinkSchema.safeParse(value);
  return parsed.success ? "" : parsed.error.issues[0]?.message ?? "Please check your TikTok video link.";
}
export const tiktokPaths = { vi: "/tiktok-downloader", en: "/en/tiktok-downloader", pt: "/pt/tiktok-downloader", id: "/id/tiktok-downloader" } as const;
export const tiktokSlideshowPaths = {
  vi: "/tiktok-slideshow-downloader",
  en: "/en/tiktok-slideshow-downloader",
  pt: "/pt/tiktok-slideshow-downloader",
  id: "/id/tiktok-slideshow-downloader",
} as const;
export const tiktokCopy = {
  en: { title: "TikTok Video Downloader", intro: "Save public TikTok videos with their original sound in the available quality.", placeholder: "Paste a TikTok video or photo link…", video: "Download Video", watermark: "Download with watermark", how: "How to download TikTok videos", steps: ["Open a public TikTok video", "Copy its link from Share", "Paste the link above", "Choose your video download"], note: "Public video links are processed by the Tikwm service, including a direct request from your browser when needed. Private, deleted and LIVE posts are not supported. Only save content you own or have permission to download.", ready: "Your video is ready", faq: "TikTok download questions", question: "Is every video available in HD?", answer: "Quality depends on the original video and the available source. We do not upscale videos or label them 1080p or 4K without verification." },
  vi: { title: "Trình tải video TikTok", intro: "Lưu video TikTok công khai cùng âm thanh gốc với chất lượng có sẵn.", placeholder: "Dán liên kết video hoặc ảnh TikTok…", video: "Tải video", watermark: "Tải video có watermark", how: "Cách tải video TikTok", steps: ["Mở video TikTok công khai", "Sao chép liên kết từ Chia sẻ", "Dán liên kết ở trên", "Chọn video để tải xuống"], note: "Liên kết video công khai được xử lý qua dịch vụ Tikwm, kể cả yêu cầu trực tiếp từ trình duyệt của bạn khi cần. Không hỗ trợ video riêng tư, đã xóa và LIVE. Chỉ tải nội dung bạn sở hữu hoặc được phép lưu.", ready: "Video đã sẵn sàng", faq: "Câu hỏi về tải TikTok", question: "Mọi video đều có chất lượng HD không?", answer: "Chất lượng phụ thuộc vào video gốc và nguồn có sẵn. Chúng tôi không nâng độ phân giải hoặc gắn nhãn 1080p hay 4K khi chưa xác minh." },
  pt: { title: "Baixar vídeos do TikTok", intro: "Salve vídeos públicos do TikTok com o áudio original na qualidade disponível.", placeholder: "Cole o link do vídeo ou das fotos do TikTok…", video: "Baixar vídeo", watermark: "Baixar com marca d’água", how: "Como baixar vídeos do TikTok", steps: ["Abra um vídeo público do TikTok", "Copie o link em Compartilhar", "Cole o link acima", "Escolha o vídeo para baixar"], note: "Links públicos são processados pelo serviço Tikwm, incluindo uma solicitação direta do seu navegador quando necessário. Vídeos privados, excluídos e LIVE não são suportados. Baixe apenas conteúdo seu ou autorizado.", ready: "Seu vídeo está pronto", faq: "Perguntas sobre downloads do TikTok", question: "Todos os vídeos estão disponíveis em HD?", answer: "A qualidade depende do vídeo original e da fonte disponível. Não aumentamos a resolução nem rotulamos vídeos como 1080p ou 4K sem verificação." },
  id: { title: "Pengunduh Video TikTok", intro: "Simpan video TikTok publik dengan suara asli dalam kualitas yang tersedia.", placeholder: "Tempel tautan video atau foto TikTok…", video: "Unduh video", watermark: "Unduh dengan watermark", how: "Cara mengunduh video TikTok", steps: ["Buka video TikTok publik", "Salin tautan dari Bagikan", "Tempel tautan di atas", "Pilih unduhan video"], note: "Tautan video publik diproses melalui layanan Tikwm, termasuk permintaan langsung dari browser Anda bila diperlukan. Video privat, dihapus dan LIVE tidak didukung. Unduh hanya konten milik Anda atau yang diizinkan.", ready: "Video Anda siap", faq: "Pertanyaan unduhan TikTok", question: "Apakah semua video tersedia dalam HD?", answer: "Kualitas bergantung pada video asli dan sumber yang tersedia. Kami tidak meningkatkan resolusi atau memberi label 1080p atau 4K tanpa verifikasi." },
};
export function isTikTokMediaUrl(value: string) {
  try { const url = new URL(value); return url.protocol === "https:" && !url.username && !url.password && !url.port && (/(^|\.)(tiktokcdn\.com|tiktokcdn-us\.com|tiktokcdn-eu\.com|tikwm\.com)$/.test(url.hostname) || /^v\d+-[a-z0-9-]+\.(?:us\.)?tiktok\.com$/.test(url.hostname)); } catch { return false; }
}
export type TikTokVideo = { id: string; title: string; author: string; cover: string; size: number; watermarkSize: number; watermark: boolean; source?: string | undefined };
// Some static-looking posts already have a native playable file in the provider response.
export function hasNativeSinglePhotoVideo(data: { images?: unknown; play?: unknown; size?: unknown; duration?: unknown }): boolean {
  return Array.isArray(data.images) && data.images.length === 1
    && typeof data.images[0] === "string" && isTikTokMediaUrl(data.images[0])
    && typeof data.play === "string" && isTikTokMediaUrl(data.play)
    && typeof data.size === "number" && Number.isFinite(data.size) && data.size > 0
    && typeof data.duration === "number" && Number.isFinite(data.duration) && data.duration > 0;
}
export type TikTokSlideshow = {
  id: string;
  title: string;
  author: string;
  photos: string[];
  username?: string;
  avatar?: string;
  stats?: Partial<Record<"views" | "comments" | "shares", number>>;
  audio: string;
};

export function tiktokSlideshow(data: {
  id: string;
  title?: unknown;
  author?: { nickname?: unknown; unique_id?: unknown; avatar?: unknown } | undefined;
  images?: unknown;
  music?: unknown;
  play_count?: unknown;
  comment_count?: unknown;
  share_count?: unknown;
}): TikTokSlideshow | null {
  if (!/^\d{10,25}$/.test(data.id) || !Array.isArray(data.images) || !data.images.length || data.images.length > 35) return null;
  const photos = data.images.filter((url): url is string => typeof url === "string" && isTikTokMediaUrl(url));
  if (photos.length !== data.images.length) return null;
  const username = data.author?.unique_id;
  const avatar = data.author?.avatar;
  const count = (value: unknown) => typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : undefined;
  const views = count(data.play_count);
  const comments = count(data.comment_count);
  const shares = count(data.share_count);
  return {
    id: data.id,
    title: typeof data.title === "string" && data.title ? data.title : "TikTok slideshow",
    author: typeof data.author?.nickname === "string" ? data.author.nickname : "",
    photos,
    ...(typeof username === "string" && /^[a-zA-Z0-9_.]{1,64}$/.test(username) && { username }),
    ...(typeof avatar === "string" && isTikTokMediaUrl(avatar) && { avatar }),
    ...((views !== undefined || comments !== undefined || shares !== undefined) && { stats: {
      ...(views !== undefined && { views }),
      ...(comments !== undefined && { comments }),
      ...(shares !== undefined && { shares }),
    } }),
    audio: typeof data.music === "string" && isTikTokMediaUrl(data.music) ? data.music : "",
  };
}

export function tiktokSlideMedia(id: string, variant: "photo" | "audio", url: string, index?: number) {
  const query = new URLSearchParams({ id, variant, url });
  if (index !== undefined) query.set("index", String(index));
  return "/api/public/tiktok-download?" + query.toString();
}

// Browser-side lookup: Tikwm allows CORS, so each visitor uses their own rate limit instead of the shared server IP.
export function canonicalTikTokPost(value: string): { url: string; id: string; kind: "video" | "photo" } | null {
  if (!tiktokLinkSchema.safeParse(value).success) return null;
  const parsed = new URL(value);
  const match = /^\/@([^/]+)\/(video|photo)\/(\d{10,25})\/?$/.exec(parsed.pathname);
  if (!match?.[1] || !match[3] || (match[2] !== "video" && match[2] !== "photo")) return null;
  return { url: `https://www.tiktok.com/@${match[1]}/${match[2]}/${match[3]}`, id: match[3], kind: match[2] };
}

export const TIKTOK_BROWSER_TIMEOUT_MS = 12_000;
export async function resolveTikTokInBrowser(url: string, resolveShort?: (url: string) => Promise<string>): Promise<TikTokVideo | TikTokSlideshow | null> {
  try {
    const post = canonicalTikTokPost(url) ?? (resolveShort ? canonicalTikTokPost(await resolveShort(url)) : null);
    if (!post) return null;
    url = post.url;
    const response = await fetch("https://www.tikwm.com/api/", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ url }), signal: AbortSignal.timeout(TIKTOK_BROWSER_TIMEOUT_MS) });
    if (!response.ok) return null;
    const body = await response.json() as { code?: number; data?: { id?: unknown; title?: unknown; cover?: unknown; play?: unknown; wmplay?: unknown; size?: unknown; wm_size?: unknown; duration?: unknown; images?: unknown; music?: unknown; play_count?: unknown; comment_count?: unknown; share_count?: unknown; author?: { nickname?: unknown; unique_id?: unknown; avatar?: unknown } } };
    const data = body.data;
    if (body.code !== 0 || !data || data.id !== post.id) return null;
    const nativePhotoVideo = hasNativeSinglePhotoVideo(data);
    if (Array.isArray(data.images) && data.images.length && !nativePhotoVideo) return tiktokSlideshow({ ...data, id: data.id });
    if (post.kind === "photo" && !nativePhotoVideo) return null;
    if (typeof data.play !== "string" || !isTikTokMediaUrl(data.play)) return null;
    const text = (value: unknown) => typeof value === "string" ? value : "";
    const num = (value: unknown) => typeof value === "number" ? value : 0;
    return { id: data.id, title: text(data.title) || "TikTok video", author: text(data.author?.nickname), cover: isTikTokMediaUrl(text(data.cover)) ? text(data.cover) : "", size: num(data.size), watermarkSize: num(data.wm_size), watermark: isTikTokMediaUrl(text(data.wmplay)), source: data.play };
  } catch { return null; }
}

export const tiktokToolCopy = {
  en: {
    slideshow: { title: "TikTok Slideshow Downloader", intro: "Paste a public TikTok photo post to download individual photos or create an MP4 slideshow." },
    mp3: { title: "TikTok MP3 Downloader", intro: "Paste a public TikTok video link and choose the MP3 option to save its original sound." },
  },
  vi: {
    slideshow: { title: "Trình tải ảnh TikTok", intro: "Dán liên kết bài đăng ảnh TikTok công khai để tải từng ảnh hoặc tạo trình chiếu MP4." },
    mp3: { title: "Trình tải MP3 TikTok", intro: "Dán liên kết video TikTok công khai và chọn MP3 để lưu âm thanh gốc." },
  },
  pt: {
    slideshow: { title: "Baixar slideshows do TikTok", intro: "Cole o link de um post público de fotos do TikTok para baixar cada imagem ou criar um MP4." },
    mp3: { title: "Baixar MP3 do TikTok", intro: "Cole o link de um vídeo público do TikTok e escolha MP3 para salvar o áudio original." },
  },
  id: {
    slideshow: { title: "Pengunduh Slideshow TikTok", intro: "Tempel tautan foto TikTok publik untuk mengunduh setiap foto atau membuat slideshow MP4." },
    mp3: { title: "Pengunduh MP3 TikTok", intro: "Tempel tautan video TikTok publik dan pilih MP3 untuk menyimpan audio asli." },
  },
} as const;
