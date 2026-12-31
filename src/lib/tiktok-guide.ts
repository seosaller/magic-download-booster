import type { Language } from "./i18n";

type Guide = {
  description: string;
  formats: string;
  cards: readonly [string, string, string];
  troubleshooting: string;
  tip: string;
  faqs: readonly (readonly [question: string, answer: string])[];
  related: string;
};

export const tiktokGuide: Record<Language, Guide> = {
  en: {
    description: "Download public TikTok videos, save photos from a slideshow, create an MP4 with the original sound, or convert a TikTok video to MP3.",
    formats: "Choose what to save from TikTok",
    cards: [
      "Save the available video file and its original sound. The choices shown depend on the source TikTok makes available for that post.",
      "Save a single photo directly in its original format. If a playable video is supplied for the post, download that original video instead. Multiple photos can be combined into an MP4 slideshow.",
      "Choose the MP3 option after loading a public TikTok video. The conversion keeps the sound you hear in the video, including speech and music.",
    ],
    troubleshooting: "When a TikTok link or download fails",
    tip: "Open the post in TikTok and copy a fresh link from Share. If a photo preview worked earlier but its download fails now, process the post link again to refresh the media sources. Keep this tab open while an MP4 is being created.",
    faqs: [
      ["How do I download a TikTok photo slideshow?", "Copy the public post link from Share, paste it above and select Download. Save any photo individually, or choose Create MP4 slideshow to save the full carousel as a video."],
      ["How long is the exported MP4 slideshow?", "Single photos download directly without conversion. A supplied playable video retains its original duration. For multiple photos, the slideshow follows the available audio duration or shows each photo for three seconds without audio."],
      ["Is the slideshow audio download always an MP3?", "The slideshow audio button saves the original audio file in the format supplied by the source, which can be M4A. To convert the sound from a regular TikTok video to MP3, choose the MP3 option in its video results."],
      ["Where does the MP4 go on a phone or tablet?", "Check your browser’s downloads list or the Files app. If the automatic download is blocked, tap Download MP4 slideshow. On devices that support file sharing, Share or save MP4 opens the system share menu."],
      ["Why is the HD or watermark option missing?", "The available files depend on the original post and its sources. A missing option means the downloader did not receive that format for this post."],
      ["Can I download a private TikTok post or LIVE?", "The downloader supports public video and photo posts. Private, deleted and LIVE posts are unsupported. Save only material you own or have permission to download."],
    ],
    related: "Other download tools",
  },
  vi: {
    description: "Tải video TikTok công khai, lưu từng ảnh, tạo trình chiếu MP4 có âm thanh gốc hoặc chuyển âm thanh video sang MP3.",
    formats: "Chọn định dạng tải từ TikTok",
    cards: [
      "Lưu video cùng âm thanh gốc ở chất lượng có sẵn cho bài đăng.",
      "Tải trực tiếp ảnh gốc hoặc video gốc nếu nguồn cung cấp. Với nhiều ảnh, bạn có thể tạo trình chiếu MP4.",
      "Mở một video TikTok công khai rồi chọn MP3 để lưu lời thoại và nhạc trong video.",
    ],
    troubleshooting: "Khi liên kết hoặc lượt tải gặp lỗi",
    tip: "Mở bài đăng trong TikTok và sao chép lại liên kết từ mục Chia sẻ. Nếu tệp hết hạn, hãy xử lý lại liên kết và giữ tab mở trong khi tạo MP4.",
    faqs: [
      ["Làm sao tải bộ ảnh TikTok?", "Dán liên kết công khai, chọn Tải xuống, rồi tải từng ảnh hoặc chọn tạo trình chiếu MP4."],
      ["Video trình chiếu dài bao lâu?", "Ảnh đơn tải trực tiếp mà không chuyển đổi. Video có sẵn giữ nguyên thời lượng. Với nhiều ảnh, thời lượng theo âm thanh gốc nếu có, hoặc ba giây mỗi ảnh."],
      ["Tệp MP4 được lưu ở đâu?", "Kiểm tra mục tải xuống của trình duyệt hoặc ứng dụng Tệp. Nếu tải tự động bị chặn, hãy bấm nút tải MP4."],
      ["Âm thanh gốc có luôn là MP3 không?", "Định dạng âm thanh gốc phụ thuộc nguồn và có thể là M4A. Với video TikTok thông thường, hãy chọn tùy chọn chuyển sang MP3."],
    ],
    related: "Công cụ tải khác",
  },
  pt: {
    description: "Baixe vídeos públicos do TikTok, salve fotos, crie um slideshow MP4 com áudio original ou converta o som de um vídeo em MP3.",
    formats: "Escolha o que baixar do TikTok",
    cards: [
      "Salve o vídeo e o áudio original na qualidade disponível para a publicação.",
      "Baixe diretamente a foto original ou o vídeo original quando disponível. Para várias fotos, crie um slideshow em MP4.",
      "Processe um vídeo público do TikTok e selecione MP3 para salvar o som, incluindo as falas e a música.",
    ],
    troubleshooting: "Quando o link ou o download falha",
    tip: "Abra a publicação no TikTok e copie um link novo em Compartilhar. Se o arquivo expirar, processe o link novamente. Mantenha a aba aberta durante a criação do MP4.",
    faqs: [
      ["Como baixar um slideshow do TikTok?", "Cole o link público, selecione Baixar e salve cada foto ou crie um slideshow em MP4."],
      ["Qual é a duração do slideshow em MP4?", "Uma foto é baixada diretamente sem conversão. Um vídeo disponível mantém sua duração original. Para várias fotos, a duração acompanha o áudio disponível ou três segundos por foto."],
      ["Onde encontro o MP4 no celular?", "Veja os downloads do navegador ou o aplicativo Arquivos. Se o download automático for bloqueado, use o botão de download do MP4."],
      ["O áudio original sempre é MP3?", "O formato vem da fonte e pode ser M4A. Para converter o som de um vídeo comum do TikTok, selecione MP3 no resultado."],
    ],
    related: "Outras ferramentas de download",
  },
  id: {
    description: "Unduh video TikTok publik, simpan foto, buat slideshow MP4 dengan audio asli, atau ubah suara video TikTok ke MP3.",
    formats: "Pilih yang ingin diunduh dari TikTok",
    cards: [
      "Simpan video beserta audio aslinya dalam kualitas yang tersedia untuk unggahan tersebut.",
      "Unduh foto asli langsung atau video asli jika tersedia. Untuk beberapa foto, buat slideshow MP4.",
      "Buka hasil video TikTok publik dan pilih MP3 untuk menyimpan suaranya, termasuk percakapan dan musik.",
    ],
    troubleshooting: "Saat tautan atau unduhan gagal",
    tip: "Buka unggahan di TikTok dan salin tautan baru dari menu Bagikan. Jika berkas kedaluwarsa, proses ulang tautannya. Biarkan tab tetap terbuka saat MP4 dibuat.",
    faqs: [
      ["Bagaimana cara mengunduh slideshow TikTok?", "Tempel tautan publik, pilih Unduh, lalu simpan masing-masing foto atau buat slideshow MP4."],
      ["Berapa lama durasi slideshow MP4?", "Satu foto diunduh langsung tanpa konversi. Video yang tersedia mempertahankan durasi asli. Untuk beberapa foto, durasi mengikuti audio yang tersedia atau tiga detik per foto."],
      ["Di mana MP4 tersimpan di ponsel?", "Periksa daftar unduhan browser atau aplikasi File. Jika unduhan otomatis diblokir, ketuk tombol unduh MP4."],
      ["Apakah audio asli selalu MP3?", "Format audio asli mengikuti sumber dan bisa berupa M4A. Untuk mengonversi suara dari video TikTok biasa, pilih opsi MP3."],
    ],
    related: "Alat unduh lainnya",
  },
};
