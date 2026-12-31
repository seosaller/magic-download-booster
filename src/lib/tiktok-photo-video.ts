// A one-photo TikTok post is a still image, not a playable video URL.
// Export it as a short video without inventing or downloading a sound track.
export const TIKTOK_SINGLE_PHOTO_SECONDS = 5;

export function tiktokSinglePhotoVideoArgs(frame: string, output: string): string[] {
  return [
    "-loop", "1", "-framerate", "12", "-i", frame,
    "-t", String(TIKTOK_SINGLE_PHOTO_SECONDS), "-an",
    "-vf", "format=yuv420p", "-c:v", "libx264", "-preset", "ultrafast",
    "-movflags", "+faststart", output,
  ];
}
