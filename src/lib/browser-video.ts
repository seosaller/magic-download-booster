import type { FFmpeg } from "@ffmpeg/ffmpeg";
import coreURL from "../../node_modules/@ffmpeg/core/dist/esm/ffmpeg-core.js?url";
import localWasmURL from "../../node_modules/@ffmpeg/core/dist/esm/ffmpeg-core.wasm?url";
import classWorkerURL from "./video-worker?worker&url";
import { tiktokSlideMedia, type TikTokSlideshow } from "./tiktok";
import { assertLocalVideoSize, videoMergeArgs } from "./video-merge";
import { TIKTOK_SINGLE_PHOTO_SECONDS, tiktokSinglePhotoVideoArgs } from "./tiktok-photo-video";

const cdnWasmUrl = "https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/esm/ffmpeg-core.wasm";
const unpkgWasmUrl = "https://unpkg.com/@ffmpeg/core@0.12.10/dist/esm/ffmpeg-core.wasm";

let cachedWasmBlob: Blob | undefined;

async function fetchWasmBlob(url: string, signal: AbortSignal, limit: number, onProgress?: (ratio: number) => void): Promise<Blob> {
  if (cachedWasmBlob) {
    onProgress?.(1);
    return cachedWasmBlob;
  }
  const timeoutSignal = AbortSignal.timeout(limit);
  const combined = AbortSignal.any([signal, timeoutSignal]);
  const response = await fetch(url, { signal: combined, cache: "force-cache" });
  if (!response.ok || !response.body) {
    throw new Error(`Failed to fetch WASM (${response.status})`);
  }
  const total = Number(response.headers.get("content-length") ?? 32_232_419);
  const reader = response.body.getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let loaded = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      loaded += value.byteLength;
      chunks.push(new Uint8Array(value));
      if (total > 0) onProgress?.(Math.min(1, loaded / total));
    }
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  }
  const blob = new Blob(chunks, { type: "application/wasm" });
  cachedWasmBlob = blob;
  return blob;
}

async function loadVideoEngine(ffmpeg: FFmpeg, signal: AbortSignal, onProgress?: (percent: number) => void) {
  const workerURL = new URL(classWorkerURL, location.href).href;
  async function load(wasmSource: string, limit: number, script = new URL(coreURL, location.href).href) {
    signal.throwIfAborted();
    const blob = await fetchWasmBlob(wasmSource, signal, limit, ratio => {
      onProgress?.(Math.round(5 + ratio * 13));
    });
    const wasmObjectURL = URL.createObjectURL(blob);
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        ffmpeg.load({ coreURL: script, wasmURL: wasmObjectURL, classWorkerURL: workerURL }, { signal }),
        new Promise<never>((_, reject) => {
          timeout = setTimeout(() => reject(new Error("MP4 engine load timed out.")), 30_000);
        }),
      ]);
    } catch (error) {
      ffmpeg.terminate();
      throw error;
    } finally {
      clearTimeout(timeout);
      URL.revokeObjectURL(wasmObjectURL);
    }
  }

  const attempts: [string, number, string?][] = [
    [new URL(localWasmURL, location.href).href, 120_000],
    [cdnWasmUrl, 120_000],
    [cdnWasmUrl, 120_000, cdnWasmUrl.replace(/\.wasm$/, ".js")],
    [unpkgWasmUrl, 120_000, unpkgWasmUrl.replace(/\.wasm$/, ".js")],
  ];

  let lastError: unknown;
  for (const [wasm, limit, script] of attempts) {
    try {
      await load(wasm, limit, script);
      return;
    } catch (error) {
      lastError = error;
      signal.throwIfAborted();
    }
  }
  throw lastError;
}

export async function mergeBrowserVideo(video: string, audio: string, signal: AbortSignal, progress: (value: number) => void, expectedHeight?: number, expectedWidth?: number): Promise<{ url: string; size: number }> {
  const { FFmpeg } = await import("@ffmpeg/ffmpeg");
  const ffmpeg = new FFmpeg();
  const controller = new AbortController();
  const stop = () => { controller.abort(); ffmpeg.terminate(); };
  signal.addEventListener("abort", stop, { once: true });
  const timeout = setTimeout(stop, 300_000);
  let total = 0;
  async function readMedia(url: string) {
    const response = await fetch(`/api/public/download?type=mp4&url=${encodeURIComponent(url)}`, { signal: controller.signal, redirect: "error", cache: "no-store" });
    if (!response.ok || !response.body || /text\/|application\/json/i.test(response.headers.get("content-type") ?? "")) throw new Error("The video source is unavailable. Paste the Facebook link again or use HD/SD.");
    assertLocalVideoSize(total + Number(response.headers.get("content-length") ?? 0));
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        size += value.byteLength;
        total += value.byteLength;
        assertLocalVideoSize(total);
        chunks.push(value);
      }
    } catch (error) { await reader.cancel(); throw error; }
    const data = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { data.set(chunk, offset); offset += chunk.byteLength; }
    if (!size) throw new Error("Empty media");
    return data;
  }
  try {
    if (signal.aborted) throw new Error("Video processing cancelled.");
    progress(5);
    // Conversion still requires complete inputs, but engine startup and both
    // bounded media reads no longer wait for one another.
    const loading = loadVideoEngine(ffmpeg, controller.signal, value => progress(value)).catch(() => {
      throw new Error("Video processing failed to start after trying the backup engine. Use CloudConvert or HD/SD.");
    });
    const media = Promise.all([readMedia(video), readMedia(audio)]).catch(error => {
      if (error instanceof Error && /too large/.test(error.message)) throw error;
      throw new Error("The video source is unavailable. Refresh the link or use HD/SD.");
    });
    const [, [videoData, audioData]] = await Promise.all([loading, media]);
    progress(20);
    await ffmpeg.writeFile("video.mp4", videoData);
    progress(45);
    await ffmpeg.writeFile("audio.m4a", audioData);
    progress(65);
    ffmpeg.on("progress", ({ progress: value }) => progress(Math.min(95, 65 + Math.max(0, value) * 30)));
    const code = await ffmpeg.exec(videoMergeArgs(), 180_000);
    if (code !== 0) throw new Error("Free video processing failed. Try CloudConvert or download HD/SD instead.");
    const output = await ffmpeg.readFile("output.mp4");
    if (typeof output === "string" || !output.byteLength) throw new Error("The processed video is empty. Please try again.");
    const blob = new Blob([new Uint8Array(output)], { type: "video/mp4" });
    await ffmpeg.ffprobe(["-v", "error", "-show_entries", "stream=codec_type,width,height", "-of", "json", "output.mp4", "-o", "metadata.json"], 15_000);
    const metadata = await ffmpeg.readFile("metadata.json", "utf8");
    if (typeof metadata !== "string") throw new Error("Unable to verify the processed video resolution.");
    const streams = (JSON.parse(metadata) as { streams?: { codec_type?: string; height?: number; width?: number }[] }).streams ?? [];
    const picture = streams.find(stream => stream.codec_type === "video");
    if (!picture?.height || !streams.some(stream => stream.codec_type === "audio")) throw new Error("Unable to verify the processed video resolution and original audio.");
    if ((expectedHeight && picture.height !== expectedHeight) || (expectedWidth && picture.width !== expectedWidth)) throw new Error(`The source is ${picture.width}×${picture.height}, not the advertised resolution. Process the Facebook link again.`);
    progress(100);
    return { url: URL.createObjectURL(blob), size: blob.size };
  } catch (error) {
    if (signal.aborted) throw new Error("Video processing cancelled.");
    if (controller.signal.aborted) throw new Error("Free video processing stopped or took too long. Try CloudConvert or download HD/SD instead.");
    if (error instanceof Error && /too large|source is unavailable|processing failed|processed video is empty|advertised resolution|verify the processed video resolution|failed to start/.test(error.message)) throw error;
    throw new Error("The video could not be merged on this device. Try CloudConvert or HD/SD.");
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener("abort", stop);
    stop();
  }
}
export async function renderTikTokSlideshow(
  slideshow: TikTokSlideshow,
  signal: AbortSignal,
  progress: (value: number) => void,
): Promise<Blob> {
  const { FFmpeg } = await import("@ffmpeg/ffmpeg");
  signal.throwIfAborted();
  const ffmpeg = new FFmpeg();
  const controller = new AbortController();
  const stop = () => { controller.abort(); ffmpeg.terminate(); };
  signal.addEventListener("abort", stop, { once: true });
  const timeout = setTimeout(stop, 300_000);
  let total = 0;
  let failure = "The MP4 engine could not load. Check your connection and retry.";

  async function readMedia(url: string, kind: "image" | "audio") {
    const response = await fetch(url, { signal: controller.signal });
    const type = response.headers.get("Content-Type") || "";
    if (!response.ok || !response.body || !type.startsWith(kind + "/")) throw new Error("A slideshow source expired. Process the TikTok link again.");
    const reader = response.body.getReader();
    const chunks: Uint8Array<ArrayBuffer>[] = [];
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        assertLocalVideoSize(total);
        chunks.push(new Uint8Array(value));
      }
    } catch (error) {
      await reader.cancel();
      throw error;
    }
    return new Blob(chunks, { type });
  }

  try {
    progress(2);
    const canvas = document.createElement("canvas");
    canvas.width = 720;
    canvas.height = 1280;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Slideshow rendering is unavailable in this browser.");
    await loadVideoEngine(ffmpeg, controller.signal, value => progress(value));
    progress(10);
    const frames: string[] = [];
    for (let offset = 0; offset < slideshow.photos.length; offset += 3) {
      failure = "A slideshow photo could not load. Paste the TikTok link again to refresh its photos.";
      const batch = await Promise.all(slideshow.photos.slice(offset, offset + 3).map((url, index) =>
        readMedia(tiktokSlideMedia(slideshow.id, "photo", url, offset + index + 1), "image")));
      failure = "A slideshow photo could not be prepared by this browser.";
      for (const [batchIndex, photo] of batch.entries()) {
        const index = offset + batchIndex;
        const photoUrl = URL.createObjectURL(photo);
        try {
          const image = new Image();
          image.src = photoUrl;
          await image.decode();
          controller.signal.throwIfAborted();
          const scale = Math.min(canvas.width / image.naturalWidth, canvas.height / image.naturalHeight);
          const width = image.naturalWidth * scale;
          const height = image.naturalHeight * scale;
          context.fillStyle = "#000";
          context.fillRect(0, 0, canvas.width, canvas.height);
          context.drawImage(image, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
        } finally {
          URL.revokeObjectURL(photoUrl);
        }
        const frame = await new Promise<Blob>((resolve, reject) => {
          canvas.toBlob(blob => {
            if (blob) resolve(blob);
            else reject(new Error("Unable to prepare the slideshow photo."));
          }, "image/jpeg", 0.9);
        });
        const filename = `slide-${index}.jpg`;
        await ffmpeg.writeFile(filename, new Uint8Array(await frame.arrayBuffer()), { signal: controller.signal });
        frames.push(filename);
        progress(10 + Math.round((index + 1) * 55 / slideshow.photos.length));
      }
    }
    const single = frames.length === 1;
    if (!frames.length) throw new Error("No photos were found.");
    let duration = single ? TIKTOK_SINGLE_PHOTO_SECONDS : frames.length * 3;
    const args = single
      ? tiktokSinglePhotoVideoArgs(frames[0]!, "slideshow.mp4")
      : ["-f", "concat", "-safe", "1", "-i", "slides.txt"];
    if (!single && slideshow.audio) {
      failure = "The original audio could not load or be read. Paste the TikTok link again to refresh it.";
      const audio = await readMedia(tiktokSlideMedia(slideshow.id, "audio", slideshow.audio), "audio");
      await ffmpeg.writeFile("sound", new Uint8Array(await audio.arrayBuffer()), { signal: controller.signal });
      await ffmpeg.ffprobe([
        "-v", "error", "-select_streams", "a:0", "-show_entries", "stream=duration,codec_name:format=duration",
        "-of", "json", "-o", "sound-duration.json", "sound",
      ], 15_000, { signal: controller.signal });
      const info = await ffmpeg.readFile("sound-duration.json", "utf8", { signal: controller.signal });
      if (typeof info !== "string") throw new Error("Unable to read the original audio duration.");
      const metadata = JSON.parse(info) as { streams?: { duration?: string; codec_name?: string }[]; format?: { duration?: string } };
      const audioDuration = [metadata.streams?.[0]?.duration, metadata.format?.duration]
        .map(Number).find(seconds => Number.isFinite(seconds) && seconds > 0);
      if (audioDuration === undefined) throw new Error("Unable to read the original audio duration.");
      duration = audioDuration;
      args.push("-i", "sound", "-map", "0:v", "-map", "1:a:0");
      if (metadata.streams?.[0]?.codec_name === "aac") args.push("-c:a", "copy");
      else args.push("-c:a", "aac", "-b:a", "160k");
    }

    if (!single) {
      const secondsPerSlide = duration / frames.length;
      const playlist = frames.map(name => `file '${name}'\nduration ${secondsPerSlide.toFixed(6)}\n`).join("") + `file '${frames.at(-1)}'\n`;
      await ffmpeg.writeFile("slides.txt", new TextEncoder().encode(playlist), { signal: controller.signal });

      // Extend the last frame through any rounding at the video frame boundary.
      args.push("-t", duration.toFixed(6), "-vf", "fps=12,tpad=stop_mode=clone:stop_duration=1,format=yuv420p",
        "-c:v", "libx264", "-preset", "ultrafast", "-movflags", "+faststart", "slideshow.mp4");
    }
    failure = "MP4 encoding could not finish in this browser. Keep the tab open and retry.";
    progress(75);
    let reported = 75;
    ffmpeg.on("progress", ({ time }) => {
      const percent = Math.min(99, 75 + Math.floor(25 * time / (duration * 1_000_000)));
      if (percent > reported) {
        reported = percent;
        progress(percent);
      }
    });
    const code = await ffmpeg.exec(args, 240_000, { signal: controller.signal });
    if (code !== 0) throw new Error("The slideshow could not be rendered. Try downloading the photos individually.");
    const output = await ffmpeg.readFile("slideshow.mp4", "binary", { signal: controller.signal });
    if (typeof output === "string" || !output.byteLength) throw new Error("The slideshow video is empty.");
    progress(100);
    return new Blob([new Uint8Array(output)], { type: "video/mp4" });
  } catch (error) {
    if (signal.aborted) throw error;
    if (controller.signal.aborted) throw new Error("MP4 creation timed out. Keep this tab open and try again.");
    throw new Error(failure, { cause: error });
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener("abort", stop);
    controller.abort();
    ffmpeg.terminate();
  }
}

export async function encodeBrowserMp3(source: string, signal: AbortSignal, progress: (value: number) => void) {
  const { FFmpeg } = await import("@ffmpeg/ffmpeg");
  signal.throwIfAborted();
  const ffmpeg = new FFmpeg();
  const cleanup = new AbortController();
  const deadline = AbortSignal.any([signal, cleanup.signal, AbortSignal.timeout(180_000)]);
  const stop = () => ffmpeg.terminate();
  deadline.addEventListener("abort", stop, { once: true });
  const inputLimit = 64 * 1024 * 1024;
  const tooLarge = "This source exceeds the 64 MB browser MP3 limit. Video downloads are still available.";
  async function readSource() {
    const response = await fetch(source, { signal: deadline, redirect: "error", cache: "no-store" });
    const type = response.headers.get("content-type") ?? "";
    if (!response.ok || !response.body || !/^(audio\/|video\/|application\/(octet-stream|mp4))/i.test(type)) {
      await response.body?.cancel().catch(() => {});
      throw new Error("The audio source is unavailable. Process the link again to refresh it.");
    }
    if (Number(response.headers.get("content-length")) > inputLimit) {
      await response.body.cancel().catch(() => {});
      throw new Error(tooLarge);
    }
    const reader = response.body.getReader();
    const chunks: Uint8Array<ArrayBuffer>[] = [];
    let size = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > inputLimit) throw new Error(tooLarge);
        chunks.push(new Uint8Array(value));
      }
    } catch (error) {
      await reader.cancel().catch(() => {});
      throw error;
    }
    return new Uint8Array(await new Blob(chunks).arrayBuffer());
  }
  try {
    progress(5);
    const [, input] = await Promise.all([loadVideoEngine(ffmpeg, deadline), readSource()]);
    await ffmpeg.writeFile("input-media", input, { signal: deadline });
    progress(25);
    ffmpeg.on("progress", ({ progress: value }) => {
      if (Number.isFinite(value)) progress(Math.min(95, Math.max(25, Math.round(25 + value * 70))));
    });
    const code = await ffmpeg.exec([
      "-i", "input-media", "-map", "0:a:0", "-vn", "-c:a", "libmp3lame",
      "-ar", "44100", "-b:a", "320k", "output.mp3",
    ], 120_000, { signal: deadline });
    if (code !== 0) throw new Error("MP3 conversion failed. This source may have no readable audio.");
    const output = await ffmpeg.readFile("output.mp3", "binary", { signal: deadline });
    if (typeof output === "string" || output.byteLength < 3) throw new Error("The MP3 output was empty.");
    const blob = new Blob([new Uint8Array(output)], { type: "audio/mpeg" });
    progress(100);
    return blob;
  } catch (error) {
    if (deadline.aborted) throw new Error("MP3 processing stopped or took too long. Please try again.");
    if (error instanceof Error && /source|64 MB|MP3 output/.test(error.message)) throw error;
    throw new Error("The browser MP3 engine could not start. Check your connection and try again.");
  } finally {
    deadline.removeEventListener("abort", stop);
    cleanup.abort();
    ffmpeg.terminate();
  }
}
