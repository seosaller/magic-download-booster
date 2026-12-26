import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { fetchFbVideo } from "@/lib/fbdl.functions";
import { MAX_PRIVATE_SOURCE_CHARS, PRIVATE_SOURCE_TEXTAREA_LIMIT, parsePrivateFacebookHtml } from "@/lib/facebook-html";
import { startRender, renderStatus } from "@/lib/render.functions";
import { mp3Source } from "@/lib/mp3";
import type { NativeSource } from "@/lib/facebook-streams";
import { fallbackVideoSource, visibleDownloadLinks, visibleNativeSources } from "@/lib/facebook-download-options";
import { MAX_FACEBOOK_LINK_LENGTH } from "@/lib/facebook-link";
import { detectDownloaderPlatform, downloaderLinkError } from "@/lib/media-link";
import { useMediaResolver, type MediaResolution } from "@/lib/media-resolver";
import { OtherMediaResult } from "@/components/other-media-result";
import { assertLocalVideoSize } from "@/lib/video-merge";
import { encodeBrowserMp3, mergeBrowserVideo } from "@/lib/browser-video";
import { DownloadButton } from "@/components/download-button";
import { Button } from "@/components/ui/button";
import { HomeContent } from "@/components/home-content";
import { ReelsContent } from "@/components/reels-content";
import { copy, type Language } from "@/lib/i18n";
import { LocalizedContent } from "@/components/localized-content";
import { Download, Music, LoaderCircle, Clipboard, X, CircleCheck, Upload } from "lucide-react";

type RenderUi = {
  state: "idle" | "working" | "done" | "error";
  progress: number;
  url?: string;
  size?: number | undefined;
  error?: string;
  needKey?: boolean;
};

function fmtSize(bytes?: number) {
  if (!bytes || bytes <= 0) return "";
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(2)} GB`;
  if (bytes >= 1e6) return `${(bytes / 1e6).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1e3))} KB`;
}

function fmtSourceSize(length: number) {
  if (length >= 1024 * 1024) return `${(length / 1024 / 1024).toFixed(2)} MB`;
  return `${Math.max(1, Math.round(length / 1024))} KB`;
}

export function DownloaderPage({ reels = false, defaultMode = "public", language = "vi", title, intro, placeholder, example, children }: { reels?: boolean; defaultMode?: "public" | "private"; language?: Language; title?: string; intro?: string; placeholder?: string; example?: string; children?: ReactNode }) {
  const t = copy[language];
  const run = useServerFn(fetchFbVideo);
  const resolveMedia = useMediaResolver();
  const begin = useServerFn(startRender);
  const check = useServerFn(renderStatus);
  const [url, setUrl] = useState("");
  const [mode, setMode] = useState<"public" | "private">(defaultMode);
  const [hasSource, setHasSource] = useState(false);
  const [sourceLocked, setSourceLocked] = useState(false);
  const [sourceError, setSourceError] = useState("");
  const rawSourceRef = useRef("");
  const [loading, setLoading] = useState(false);
  const [resolution, setResolution] = useState<MediaResolution | null>(null);
  const [requestError, setRequestError] = useState("");
  const result = resolution?.platform === "facebook" ? resolution.result : null;
  const [render, setRender] = useState<RenderUi>({ state: "idle", progress: 0 });
  const savedVideo = render.state === "done" && render.url ? result?.render : undefined;

  function isSavedVideo(source: NativeSource) {
    return savedVideo?.label === source.label &&
      (savedVideo as typeof savedVideo & { width?: number }).width === source.width &&
      savedVideo.height === source.height;
  }

  const [mp3, setMp3] = useState<RenderUi>({ state: "idle", progress: 0 });
  const mp3Bitrate = 320;
  const [apiKey, setApiKey] = useState("");
  const [keyOpen, setKeyOpen] = useState(false);
  const [pasteError, setPasteError] = useState("");
  const [linkError, setLinkError] = useState("");
  const [acceptedPaste, setAcceptedPaste] = useState(false);
  const progressDialog = useRef<HTMLDialogElement>(null);
  const urlInput = useRef<HTMLInputElement>(null);
  const sourceInput = useRef<HTMLTextAreaElement>(null);
  const sourceFileInput = useRef<HTMLInputElement>(null);
  const resultsPanel = useRef<HTMLElement>(null);
  const localController = useRef<AbortController | null>(null);
  const localFile = useRef<string | null>(null);
  function clearLocalVideo() {
    localController.current?.abort();
    localController.current = null;
    if (localFile.current) URL.revokeObjectURL(localFile.current);
    localFile.current = null;
  }

  useEffect(() => {
    if (loading || !resolution || (resolution.platform === "facebook" && !resolution.result.ok)) return;
    const frame = requestAnimationFrame(() => {
      const panel = resultsPanel.current;
      if (!panel) return;
      const scrollLimit = window.matchMedia("(max-width: 1023px)").matches ? 128 : 64;
      const distance = Math.min(scrollLimit, Math.max(0, panel.getBoundingClientRect().top - 24));
      window.scrollTo({ top: window.scrollY + distance, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
    });
    return () => cancelAnimationFrame(frame);
  }, [loading, resolution, render.state === "done", mp3.state === "done"]);

  useEffect(() => {
    const saved = localStorage.getItem("cc_api_key");
    if (saved) setApiKey(saved);
  }, []);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const converting = render.state === "working" || mp3.state === "working";
  useEffect(() => {
    const dialog = progressDialog.current;
    if (!dialog || !converting) return;
    dialog.showModal();
    return () => dialog.close();
  }, [converting]);

  const mp3Controller = useRef<AbortController | null>(null);
  const mp3File = useRef<string | null>(null);
  function clearMp3() {
    mp3Controller.current?.abort();
    mp3Controller.current = null;
    if (mp3File.current) URL.revokeObjectURL(mp3File.current);
    mp3File.current = null;
  }
  const requestVersion = useRef(0);

  useEffect(() => {
    return () => {
      clearLocalVideo();
      if (timer.current) clearTimeout(timer.current);
      clearMp3();
      requestVersion.current += 1;
    };
  }, []);

  useEffect(() => {
    if (mode === "private") restoreSourceInput();
  }, [mode, sourceLocked, hasSource, language]);

  function switchMode(next: "public" | "private") {
    if (next === mode) return;
    setMode(next);
    setPasteError("");
    setLinkError("");
    setSourceError("");
    setAcceptedPaste(false);
    setRequestError("");
  }

  function sourceFieldValue(text: string) {
    return text.length > PRIVATE_SOURCE_TEXTAREA_LIMIT
      ? `✓ Page source loaded (${fmtSourceSize(text.length)}) — click ${t.privateButton}`
      : text;
  }

  function restoreSourceInput() {
    const input = sourceInput.current;
    if (!input) return;
    input.value = rawSourceRef.current ? sourceFieldValue(rawSourceRef.current) : "";
  }

  function applyLoadedSource(text: string) {
    setSourceError("");
    setPasteError("");
    if (text.length > MAX_PRIVATE_SOURCE_CHARS) {
      rawSourceRef.current = "";
      setSourceLocked(false);
      setHasSource(false);
      if (sourceInput.current) sourceInput.current.value = "";
      setSourceError(t.privateTooLarge);
      return;
    }
    rawSourceRef.current = text;
    setSourceLocked(text.length > PRIVATE_SOURCE_TEXTAREA_LIMIT);
    if (sourceInput.current) sourceInput.current.value = sourceFieldValue(text);
    setHasSource(Boolean(text.trim()));
  }

  function clearSourceInput() {
    rawSourceRef.current = "";
    setSourceLocked(false);
    setHasSource(false);
    setSourceError("");
    setPasteError("");
    setResolution(null);
    if (sourceInput.current) {
      sourceInput.current.value = "";
      sourceInput.current.focus();
    }
    if (sourceFileInput.current) sourceFileInput.current.value = "";
  }

  function onPrivateSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;
    const content = rawSourceRef.current || sourceInput.current?.value || "";
    if (content.startsWith("✓ Page source loaded")) {
      setSourceError(t.privateEmpty);
      sourceInput.current?.focus();
      return;
    }
    if (!content.trim()) {
      setSourceError(t.privateEmpty);
      sourceInput.current?.focus();
      return;
    }
    clearLocalVideo();
    clearMp3();
    if (timer.current) clearTimeout(timer.current);
    requestVersion.current += 1;
    setSourceError("");
    setRequestError("");
    setRender({ state: "idle", progress: 0 });
    setMp3({ state: "idle", progress: 0 });
    try {
      const parsed = parsePrivateFacebookHtml(content, t.privateNotFound, t.privateTooLarge);
      if (!parsed.ok) {
        setResolution(null);
        setSourceError(parsed.error ?? t.privateNotFound);
        return;
      }
      setResolution({ platform: "facebook", result: parsed });
    } catch {
      setResolution(null);
      setSourceError(t.privateParseError);
    }
  }

  async function pasteSource() {
    setPasteError("");
    setSourceError("");
    try {
      if (!navigator.clipboard?.readText) throw new Error("Clipboard unavailable");
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        setPasteError("Your clipboard is empty. Copy the page source first, or paste it into the box manually.");
        return;
      }
      if (text.length > MAX_PRIVATE_SOURCE_CHARS) {
        setSourceError(t.privateTooLarge);
        return;
      }
      applyLoadedSource(text);
    } catch {
      setPasteError("Clipboard access was denied. Please paste the page source into the box manually.");
    }
    sourceInput.current?.focus();
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;
    const validationError = downloaderLinkError(url);
    setLinkError(validationError);
    if (validationError) { urlInput.current?.focus(); return; }
    const platform = detectDownloaderPlatform(url);
    if (!platform) return;
    setAcceptedPaste(false);
    clearLocalVideo();
    setLoading(true);
    setResolution(null);
    setRequestError("");
    setRender({ state: "idle", progress: 0 });
    setMp3({ state: "idle", progress: 0 });
    const current = ++requestVersion.current;
    clearMp3();
    if (timer.current) clearTimeout(timer.current);
    try {
      const resolved = await resolveMedia(url.trim(), platform);
      if (current === requestVersion.current) setResolution(resolved);
    } catch (error) {
      if (current === requestVersion.current) setRequestError(error instanceof Error ? error.message : "Unable to complete the request. Please check your connection and try again.");
    } finally {
      if (current === requestVersion.current) setLoading(false);
    }
  }

  async function pasteLink() {
    setPasteError("");
    setAcceptedPaste(false);
    try {
      if (!navigator.clipboard?.readText) throw new Error("Clipboard unavailable");
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        setPasteError("Your clipboard is empty. Copy a public video link first, or paste it into the box manually.");
        return;
      }
      setUrl(text.trim());
      setLinkError(downloaderLinkError(text));
      setAcceptedPaste(!downloaderLinkError(text));
    } catch {
      setPasteError("Clipboard access was denied. Please paste the link into the box manually.");
    }
    urlInput.current?.focus();
  }

  async function poll(jobId: string, tries = 0) {
    try {
      const s = await check({ data: { jobId, apiKey } });
      if (s.status === "finished" && s.url) {
        setRender({ state: "done", progress: 100, url: s.url, size: s.size });
        return;
      }
      if (s.status === "error") {
        setRender({
          state: "error",
          progress: 0,
          error: s.error ?? "Video processing failed. Please try again.",
          needKey: s.code === "credits",
        });
        if (s.code === "credits") setKeyOpen(true);
        return;
      }
      setRender({ state: "working", progress: Math.max(5, s.progress) });
      if (tries > 80) {
        setRender({
          state: "error",
          progress: 0,
          error: "Video processing took too long. Please try again.",
        });
        return;
      }
      timer.current = setTimeout(() => void poll(jobId, tries + 1), 3000);
    } catch (err) {
      setRender({ state: "error", progress: 0, error: "Unable to complete the request. Please check your connection and try again." });
    }
  }

  async function onFreeRender(selected?: NativeSource) {
    let source = selected ?? result?.render;
    if (!source || render.state === "working") return;
    clearLocalVideo();
    const controller = new AbortController();
    localController.current = controller;
    const version = requestVersion.current;
    setRender({ state: "working", progress: 5 });
    try {
      if (result?.originalUrl && Date.now() - (result.extractedAt ?? 0) > 60_000) {
        const fresh = await run({ data: { url: result.originalUrl } });
        source = fresh.sources?.find(item => item.label === source?.label && item.height === source?.height);
        if (!source) throw new Error("This native resolution is no longer available. Process the Facebook link again or use HD/SD.");
      }
      setResolution(previous => previous?.platform === "facebook" ? { ...previous, result: { ...previous.result, render: source } } : previous);
      assertLocalVideoSize(source.size ?? 0);
      const merge = (source: NonNullable<typeof selected> | NonNullable<NonNullable<typeof result>["render"]>) => mergeBrowserVideo(source.video, source.audio, controller.signal, (progress) => {
        if (requestVersion.current === version && !controller.signal.aborted) setRender({ state: "working", progress });
      }, source.height, "width" in source && typeof source.width === "number" ? source.width : undefined);
      let output;
      try {
        output = await merge(source);
      } catch (error) {
        if (controller.signal.aborted || !result?.originalUrl || !(error instanceof Error) || !/source is unavailable/.test(error.message)) throw error;
        const fresh = await run({ data: { url: result.originalUrl } });
        controller.signal.throwIfAborted();
        const match = fresh.sources?.find(item => item.label === source?.label && item.height === source?.height);
        if (!match) throw error;
        assertLocalVideoSize(match.size ?? 0);
        output = await merge(match);
      }
      if (requestVersion.current !== version || controller.signal.aborted) { URL.revokeObjectURL(output.url); return; }
      localFile.current = output.url;
      setRender({ state: "done", progress: 100, url: output.url, size: output.size });
    } catch (error) {
      if (requestVersion.current === version && !controller.signal.aborted) setRender({ state: "error", progress: 0, error: error instanceof Error ? error.message : "Free video processing failed. Please try again." });
    }
  }

  async function onRender() {
    const r = result?.render;
    if (!r) return;
    setRender({ state: "working", progress: 5 });
    try {
      const started = await begin({
        data: { video: r.video, audio: r.audio, label: r.label, apiKey },
      });
      if (!started.ok || !started.jobId) {
        setRender({
          state: "error",
          progress: 0,
          error: started.error ?? "Video processing could not start. Please try again.",
          needKey: started.code === "credits" || started.code === "config",
        });
        if (started.code === "credits" || started.code === "config")
          setKeyOpen(true);
        return;
      }
      void poll(started.jobId);
    } catch (err) {
      setRender({ state: "error", progress: 0, error: "Unable to complete the request. Please check your connection and try again." });
    }
  }

  async function onMp3() {
    if (!result || mp3Controller.current) return;
    const controller = new AbortController();
    mp3Controller.current = controller;
    setMp3({ state: "working", progress: 5 });
    try {
      const fresh = result.originalUrl && Date.now() - (result.extractedAt ?? 0) > 60_000
        ? await run({ data: { url: result.originalUrl } }) : result;
      const source = fresh.ok ? mp3Source(fresh) : undefined;
      if (!source) throw new Error("The original audio is unavailable. Process the Facebook link again.");
      const blob = await encodeBrowserMp3(dl(source, "mp4", "audio-source"), controller.signal, (progress) => {
        if (!controller.signal.aborted) setMp3({ state: "working", progress });
      });
      if (controller.signal.aborted) return;
      const url = URL.createObjectURL(blob);
      mp3File.current = url;
      setMp3({ state: "done", progress: 100, url, size: blob.size });
    } catch (error) {
      if (!controller.signal.aborted) setMp3({ state: "error", progress: 0, error: error instanceof Error ? error.message : "MP3 conversion failed. Please try again." });
    } finally {
      if (mp3Controller.current === controller) mp3Controller.current = null;
    }
  }

  const dl = (link: string, type: "mp4" | "jpg" | "mp3", quality: string) =>
    `/api/public/download?type=${type}&name=${encodeURIComponent(
      "fb-video-" + quality.toLowerCase().replace(/[^a-z0-9]/g, ""),
    )}&url=${encodeURIComponent(link)}`;


  return (
    <div className="min-h-screen bg-background">

      <dialog ref={progressDialog} aria-labelledby="conversion-title"
        className="fixed inset-0 m-auto w-[min(92vw,26rem)] rounded-2xl bg-card p-6 text-card-foreground shadow-xl backdrop:bg-black/50">
        <div className="flex items-center gap-3">
          <LoaderCircle className="size-5 animate-spin text-primary" />
          <h2 id="conversion-title" className="flex-1 font-semibold">
            {render.state === "working" ? t.workingVideo : t.mp3Working}
          </h2>
          <button type="button" aria-label="Minimize" onClick={() => progressDialog.current?.close()}><X /></button>
        </div>
        {[render, mp3].map((job, index) => job.state === "working" && (
          <div key={index} className="mt-4">
            <p role="status" className="text-sm">{index ? "MP3" : "MP4"} · {Math.round(job.progress)}%</p>
            <progress className="mt-2 h-2 w-full accent-primary" max={100} value={job.progress} />
          </div>
        ))}
        {render.state === "working" && <p className="mt-3 text-xs text-muted-foreground">{t.processingNote}</p>}
      </dialog>
      {converting && <button type="button" className="fixed bottom-4 right-4 z-50 rounded-full bg-primary px-4 py-2 text-primary-foreground shadow-lg"
        onClick={() => progressDialog.current?.showModal()}>{t.processing} {Math.round((render.state === "working" ? render : mp3).progress)}%</button>}
      <section className="hero-gradient px-4 py-10 sm:py-12 lg:py-16">
        <div className="mx-auto max-w-3xl text-center">
          <h1 className="text-2xl font-bold text-primary-foreground sm:text-3xl lg:text-4xl">
            {title ?? (mode === "private" ? t.privateTitle : reels ? t.reelsTitle : t.videoTitle)}
          </h1>
          <p className="mt-3 text-sm text-primary-foreground/85">
            {intro ?? (mode === "private" ? t.privateIntro : reels ? t.reelsIntro : t.videoIntro)}
          </p>

          <div className="mt-6 inline-flex rounded-xl bg-black/15 p-1 backdrop-blur-sm" role="tablist" aria-label="Download mode">
            <button
              type="button"
              role="tab"
              aria-selected={mode === "public"}
              onClick={() => switchMode("public")}
              className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition sm:text-sm ${mode === "public" ? "bg-card text-foreground shadow-sm" : "text-primary-foreground/85 hover:text-primary-foreground"}`}
            >
              {t.publicTab}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "private"}
              onClick={() => switchMode("private")}
              className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition sm:text-sm ${mode === "private" ? "bg-card text-foreground shadow-sm" : "text-primary-foreground/85 hover:text-primary-foreground"}`}
            >
              {t.privateTab}
            </button>
          </div>

          {mode === "public" ? (
          <>
          <form
            onSubmit={onSubmit}
            noValidate
            className="mt-4 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-xl bg-card p-2 shadow-card lg:flex"
          >
            <input
              type="url"
              ref={urlInput}
              required
              maxLength={MAX_FACEBOOK_LINK_LENGTH}
              value={url}
              onChange={(e) => { setUrl(e.target.value); setPasteError(""); setAcceptedPaste(false); setLinkError(linkError ? downloaderLinkError(e.target.value) : ""); }}
              onPaste={(e) => {
                const text = e.clipboardData.getData("text/plain").trim();
                // Do not suppress the browser's paste if clipboard data is unavailable.
                if (!text) return;
                e.preventDefault();
                setUrl(text);
                setPasteError("");
                setLinkError(downloaderLinkError(text));
                setAcceptedPaste(!downloaderLinkError(text));
              }}
              onBlur={() => { if (url) setLinkError(downloaderLinkError(url)); }}
              aria-invalid={Boolean(linkError)}
              aria-describedby={linkError ? "facebook-link-error" : undefined}
              aria-label={placeholder ?? (reels ? t.reelPlaceholder : t.placeholder)}
              placeholder={placeholder ?? (reels ? t.reelPlaceholder : t.placeholder)}
              disabled={loading}
              className="min-w-0 w-full rounded-lg bg-transparent px-3 py-3 text-sm text-foreground outline-none placeholder:text-muted-foreground lg:flex-1"
            />
            <Button
              type="button"
              variant={url ? "destructive" : "outline"}
              disabled={loading}
              aria-label={url ? t.clear : t.paste}
              title={url ? t.clear : t.paste}
              onClick={() => {
                if (url) { setUrl(""); setPasteError(""); setLinkError(""); setAcceptedPaste(false); urlInput.current?.focus(); }
                else void pasteLink();
              }}
              className={`h-11 w-11 shrink-0 gap-2 px-0 transition active:scale-[0.96] active:brightness-95 lg:w-auto lg:px-4 ${url ? "" : "text-primary"}`}
            >
              {url ? <X /> : <Clipboard />}
              <span className="hidden lg:inline">{url ? t.clear : t.paste}</span>
            </Button>
            <Button
              type="submit"
              disabled={loading}
              className="col-span-2 h-11 w-full rounded-lg px-6 text-sm font-semibold transition active:scale-[0.96] active:brightness-90 lg:w-auto lg:shrink-0"
            >
              {loading ? t.processing : t.download}
            </Button>
          </form>
          <div role="status" aria-live="polite" aria-atomic="true" className="lg:hidden">
            {acceptedPaste && !linkError && <p className="mt-3 flex items-center gap-2 rounded-lg bg-card px-3 py-2 text-left text-sm font-medium text-success"><CircleCheck aria-hidden="true" className="size-5 shrink-0" />{t.linkAccepted}</p>}
          </div>
          {linkError && <p id="facebook-link-error" role="alert" className="mt-3 rounded-lg bg-card px-3 py-2 text-left text-sm leading-6 text-destructive">{linkError}</p>}
          {pasteError && <p role="alert" className="mt-2 text-sm text-primary-foreground">{pasteError}</p>}
          {(example ?? (title ? "" : reels ? t.reelExample : "Ex. https://www.facebook.com/watch?v=554413541934974 or https://fb.watch/lMDZjV1O0t/")) && <p className="mt-3 break-words text-xs leading-5 text-primary-foreground/80">
            {example ?? (reels ? t.reelExample : "Ex. https://www.facebook.com/watch?v=554413541934974 or https://fb.watch/lMDZjV1O0t/")}
          </p>}
          </>
          ) : (
          <div className="mt-4 text-left">
            <form onSubmit={onPrivateSubmit} noValidate className="rounded-xl bg-card p-3 shadow-card">
              <textarea
                ref={sourceInput}
                rows={4}
                defaultValue=""
                readOnly={sourceLocked}
                onChange={(e) => {
                  if (sourceLocked) return;
                  const value = e.target.value;
                  if (value.length > PRIVATE_SOURCE_TEXTAREA_LIMIT) {
                    applyLoadedSource(value);
                    return;
                  }
                  rawSourceRef.current = value;
                  setHasSource(Boolean(value.trim()));
                  setSourceError("");
                  setPasteError("");
                }}
                onPaste={(e) => {
                  const text = e.clipboardData.getData("text/plain");
                  if (!text) return;
                  if (text.length > PRIVATE_SOURCE_TEXTAREA_LIMIT || sourceLocked) {
                    e.preventDefault();
                    applyLoadedSource(text);
                  }
                }}
                aria-invalid={Boolean(sourceError)}
                aria-label={t.privatePlaceholder}
                placeholder={t.privatePlaceholder}
                className="w-full resize-y rounded-lg border border-border bg-background/50 p-3 font-mono text-xs text-foreground outline-none focus:border-primary placeholder:font-sans placeholder:text-sm placeholder:text-muted-foreground"
              />
              <input
                ref={sourceFileInput}
                type="file"
                accept=".html,.htm,.txt,text/html,text/plain"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  try {
                    if (file.size > MAX_PRIVATE_SOURCE_CHARS) {
                      setSourceError(t.privateTooLarge);
                      e.target.value = "";
                      return;
                    }
                    applyLoadedSource(await file.text());
                  } catch {
                    setSourceError(t.privateFileError);
                  }
                }}
              />
              <div className="mt-2 flex flex-wrap items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => sourceFileInput.current?.click()}
                  className="h-10 gap-2 px-4 text-primary transition active:scale-[0.96]"
                >
                  <Upload />
                  <span>.html / .txt</span>
                </Button>
                <Button
                  type="button"
                  variant={hasSource ? "destructive" : "outline"}
                  onClick={() => {
                    if (hasSource) clearSourceInput();
                    else void pasteSource();
                  }}
                  className={`h-10 gap-2 px-4 transition active:scale-[0.96] ${hasSource ? "" : "text-primary"}`}
                >
                  {hasSource ? <X /> : <Clipboard />}
                  <span>{hasSource ? t.clear : t.paste}</span>
                </Button>
                <Button
                  type="submit"
                  className="h-10 rounded-lg px-6 text-sm font-semibold transition active:scale-[0.96]"
                >
                  {t.privateButton}
                </Button>
              </div>
            </form>
            {sourceError && <p role="alert" className="mt-3 rounded-lg bg-card px-3 py-2 text-sm leading-6 text-destructive">{sourceError}</p>}
            {pasteError && <p role="alert" className="mt-2 text-sm text-primary-foreground">{pasteError}</p>}
            <div className="mt-4 rounded-xl bg-black/15 p-4 text-xs leading-6 text-primary-foreground/90 backdrop-blur-sm sm:text-sm">
              <h2 className="font-semibold text-primary-foreground">{t.privateGuideTitle}</h2>
              <ol className="mt-2 list-decimal space-y-1 pl-5">
                {t.privateGuideSteps.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ol>
              <p className="mt-2 text-xs text-primary-foreground/80">{t.privateGuideNote}</p>
            </div>
          </div>
          )}
        </div>
      </section>

      <main className="container mx-auto px-4">
        {(loading || resolution || requestError) && (
          <section ref={resultsPanel} className="mx-auto -mt-8 max-w-3xl rounded-xl bg-card p-5 shadow-card">
            {loading && (
              <p className="py-6 text-center text-sm text-muted-foreground">
                {t.fetching}
              </p>
            )}

            {(requestError || (result && !result.ok)) && (
              <p role="alert" className="py-4 text-center text-sm text-destructive">
                {requestError || result?.error}
              </p>
            )}

            {resolution && resolution.platform !== "facebook" && <OtherMediaResult resolution={resolution} language={language} sourceUrl={url} />}

            {result?.ok && (
              <div className="grid grid-cols-[56px_minmax(0,1fr)] gap-x-3 gap-y-4 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-5">
                {result.thumbnail && (
                  <img
                    src={result.thumbnail}
                    alt={result.title ?? "Facebook video thumbnail"}
                    className="h-14 w-14 rounded-lg border border-border object-contain lg:h-[260px] lg:w-auto lg:max-w-full lg:object-contain"
                    fetchPriority="high"
                    decoding="async"
                  />
                )}
                <div className="min-w-0 max-lg:contents">
                  <h2 className="col-start-2 mb-0 line-clamp-2 text-sm font-semibold lg:mb-3 lg:text-base">
                    {result.title}
                  </h2>
                  <div className="col-span-2 flex min-w-0 flex-col gap-2">
                    {visibleDownloadLinks(result.links).map((l) => (
                      <div key={l.quality} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-t border-border py-3 lg:block lg:border-0 lg:py-0">
                        <span className="min-w-0 text-sm lg:hidden">{t.quality}: {l.quality}{l.size ? ` (${fmtSize(l.size)})` : ""}</span>
                        <DownloadButton language={language} href={dl(l.url, "mp4", l.quality)} className="h-auto shrink-0 px-4 py-2 transition active:scale-[0.96] lg:w-full lg:py-3">
                          <span className="lg:hidden">{t.download}</span>
                          <span className="hidden lg:inline">{t.download} {l.quality}{l.size ? ` (${fmtSize(l.size)})` : ""}</span>
                        </DownloadButton>
                      </div>
                    ))}
                    {(() => {
                      const fallback = fallbackVideoSource(result.sources ?? [], result.links);
                      if (!fallback || isSavedVideo(fallback)) return null;
                      return (
                        <Button
                          type="button"
                          variant="outline"
                          disabled={render.state === "working"}
                          onClick={() => void onFreeRender(fallback)}
                          className="h-auto whitespace-normal border-primary px-4 py-3 text-primary transition active:scale-[0.96]"
                        >
                          <Download />
                          {t.download} {fallback.label} ({fallback.width}×{fallback.height}{fallback.size ? ` · ~${fmtSize(fallback.size)}` : ""})
                        </Button>
                      );
                    })()}

                    {visibleNativeSources(result.sources ?? []).filter(source => !isSavedVideo(source)).map(source => (
                      <Button
                        key={source.video}
                        type="button"
                        variant="outline"
                        disabled={render.state === "working"}
                        onClick={() => void onFreeRender(source)}
                        className="h-auto whitespace-normal border-primary px-4 py-3 text-primary transition active:scale-[0.96]"
                      >
                        <Download />
                        {t.download} {source.label} ({source.width}×{source.height}
                        {source.size
                          ? ` · ~${fmtSize(source.size)}`
                          : ""}
                        )
                      </Button>
                    ))}
                    {(() => {
                      const fallback = fallbackVideoSource(result.sources ?? [], result.links);
                      if (!fallback || isSavedVideo(fallback)) return null;
                      return (
                        <Button
                          type="button"
                          variant="outline"
                          disabled={render.state === "working"}
                          onClick={() => void onFreeRender(fallback)}
                          className="h-auto whitespace-normal border-primary px-4 py-3 text-primary transition active:scale-[0.96]"
                        >
                          <Download />
                          {t.download} {fallback.label} ({fallback.width}×{fallback.height}{fallback.size ? ` · ~${fmtSize(fallback.size)}` : ""})
                        </Button>
                      );
                    })()}


                    {render.state === "done" && render.url && (
                      <DownloadButton
                        language={language}
                        variant="success"
                        filename={render.url.startsWith("blob:") ? `fb-video-${result.render?.label ?? "hq"}.mp4` : ""}
                        href={render.url.startsWith("blob:") ? render.url : dl(render.url, "mp4", result.render?.label ?? "hq")}
                        className="h-auto w-full whitespace-normal py-3 text-center font-semibold transition active:scale-[0.96]"
                      >
                        {t.save} {result.render?.label ?? "HQ"}{render.size ? ` · ${fmtSize(render.size)}` : ""}
                      </DownloadButton>
                    )}


                    {render.state === "error" && (
                      <div className="rounded-lg border border-destructive/40 p-3 text-center">
                        <p className="text-sm text-destructive">
                          {render.error}
                        </p>
                        {render.needKey && (
                          <p className="mt-2 text-xs text-muted-foreground">
                            {t.available}
                          </p>
                        )}
                        <Button
                          type="button"
                          variant="ghost"
                          onClick={() => void onFreeRender()}
                          className="mt-2 text-primary"
                        >
                          {t.retry}
                        </Button>
                        <Button type="button" variant="outline" onClick={() => void onRender()} className="mt-2 whitespace-normal">{t.cloud}</Button>
                      </div>
                    )}

                    {mp3.state === "done" && mp3.url ? (
                      <DownloadButton language={language} href={mp3.url} filename="facebook-audio-320kbps.mp3" variant="success" className="h-auto w-full whitespace-normal py-3 transition active:scale-[0.96]">
                        <Download />{t.download} MP3 · {mp3Bitrate} kbps{mp3.size ? ` · ${fmtSize(mp3.size)}` : ""}
                      </DownloadButton>
                    ) : (
                      <Button type="button" variant="outline" onClick={() => void onMp3()} disabled={mp3.state === "working"} className="h-auto w-full whitespace-normal border-primary py-3 text-primary transition active:scale-[0.96] active:brightness-90">
                        {mp3.state === "working" ? <LoaderCircle className="motion-safe:animate-spin" /> : <Music className="text-chart-2 [&_path]:stroke-chart-1 [&_circle]:fill-chart-2/20" />}
                        {mp3.state === "working" ? `${t.mp3Working} · ${mp3Bitrate} kbps… ${mp3.progress}%` : mp3.state === "error" ? `${t.mp3Retry} · ${mp3Bitrate} kbps` : `${t.download} MP3 · ${mp3Bitrate} kbps (${t.render})`}
                      </Button>
                    )}
                    {mp3.state === "working" && <div role="progressbar" aria-label="MP3 conversion" aria-valuenow={mp3.progress} aria-valuemin={0} aria-valuemax={100} className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full bg-primary transition-all" style={{ width: `${mp3.progress}%` }} /></div>}
                    {mp3.state === "error" && <p role="alert" className="text-sm text-destructive">{mp3.error}</p>}

                    {(keyOpen || apiKey) && (
                      <div className="rounded-lg border border-border p-3 text-left">
                        <p className="text-sm font-semibold">
                          {t.key}
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {t.keyBefore}{" "}
                          <a
                            href="https://cloudconvert.com/dashboard/api/v2/keys"
                            target="_blank"
                            rel="noreferrer"
                            className="cursor-pointer font-medium text-primary underline"
                          >
                            {t.keyLink}
                          </a>{" "}
                          {t.keyAfter}
                        </p>
                        <div className="mt-2 flex gap-2">
                          <input
                            type="password"
                            value={apiKey}
                            onChange={(e) => setApiKey(e.target.value)}
                            placeholder={t.keyPlaceholder}
                            className="min-w-0 flex-1 rounded-md border border-input bg-background px-3 py-2 text-sm"
                          />
                          <Button
                            type="button"
                            onClick={() => {
                              localStorage.setItem("cc_api_key", apiKey.trim());
                              setRender({ state: "idle", progress: 0 });
                              setMp3({ state: "idle", progress: 0 });
                            }}
                            className="cursor-pointer rounded-md bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground transition active:scale-[0.96] active:brightness-90 hover:bg-primary/90"
                          >
                            {t.save}
                          </Button>
                        </div>
                      </div>
                    )}

                    {result.thumbnail && (
                      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-t border-border py-3 lg:block lg:border-0 lg:py-0">
                        <span className="min-w-0 text-sm lg:hidden">{t.thumbnail}</span>
                        <DownloadButton language={language} href={dl(result.thumbnail, "jpg", "thumb")} variant="outline" className="h-auto shrink-0 px-4 py-2 transition active:scale-[0.96] lg:w-full lg:py-3">
                          <span className="lg:hidden">{t.download}</span><span className="hidden lg:inline">{t.image}</span>
                        </DownloadButton>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </section>
        )}

        {children ?? (language !== "en" ? <LocalizedContent language={language} reels={reels} onStart={() => {
          urlInput.current?.scrollIntoView({ behavior: "smooth", block: "center" });
          urlInput.current?.focus({ preventScroll: true });
        }} /> : reels ? <ReelsContent /> : <HomeContent onStart={() => {
          urlInput.current?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth", block: "center" });
          urlInput.current?.focus({ preventScroll: true });
        }} />)}
      </main>


    </div>
  );
}
