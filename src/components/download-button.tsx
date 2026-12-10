/// <reference lib="dom" />

import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { LoaderCircle } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { copy, type Language } from "@/lib/i18n";
import { cn } from "@/lib/utils";

type DownloadButtonProps = Pick<ButtonProps, "className" | "variant"> & {
  href: string;
  language: Language;
  filename?: string;
  onMp3Retry?: () => void;
  children: ReactNode;
};

export function DownloadButton({ href, language, filename = "", onMp3Retry, children, className, variant }: DownloadButtonProps) {
  // Native downloads do not expose progress to the page. Acknowledge the tap
  // briefly while leaving the browser in charge of the download and any retry.
  const [pressed, setPressed] = useState(false);
  const [error, setError] = useState("");
  const active = useRef<AbortController | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    setError("");
    setPressed(false);
    return () => {
      clearTimeout(timer.current);
      active.current?.abort();
      active.current = null;
    };
  }, [href]);

  async function downloadMp3(event: MouseEvent<HTMLAnchorElement>) {
    event.preventDefault();
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setPressed(true);
    setError("");
    try {
      const response = await fetch(href, {
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(90_000)]),
      });
      if (!response.ok || !/^audio\/mpeg(?:;|$)/i.test(response.headers.get("content-type") ?? "")) {
        await response.body?.cancel();
        throw new Error("MP3 download unavailable");
      }
      const blob = await response.blob();
      if (controller.signal.aborted) return;
      if (!blob.size) throw new Error("Empty MP3");
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename || ((new URL(href, window.location.href).searchParams.get("name") || "audio") + ".mp3");
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch {
      if (!controller.signal.aborted) setError(copy[language].mp3Retry);
    } finally {
      if (active.current === controller) {
        active.current = null;
        setPressed(false);
      }
    }
  }

  function acknowledgeDownload() {
    setPressed(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setPressed(false), 1500);
  }

  return (
    <>
      <Button
        asChild
        variant={variant}
        className={cn(
          "relative active:brightness-90",
          className,
          pressed && "brightness-90 ring-2 ring-ring",
        )}
      >
        <a href={href} download={filename} onClick={onMp3Retry ? downloadMp3 : acknowledgeDownload} aria-busy={pressed}>
          <span className={cn("inline-flex min-w-0 items-center justify-center gap-2", pressed && "opacity-0")}>
            {children}
          </span>
          {pressed && (
            <span aria-hidden="true" className="pointer-events-none absolute inset-0 grid place-items-center">
              <LoaderCircle className="motion-safe:animate-spin" />
            </span>
          )}
        </a>
      </Button>
      {error && onMp3Retry && (
        <div role="alert">
          <Button type="button" variant="outline" onClick={onMp3Retry}>{error}</Button>
        </div>
      )}
      <span role="status" className="sr-only">{pressed ? copy[language].processing : ""}</span>
    </>
  );
}
