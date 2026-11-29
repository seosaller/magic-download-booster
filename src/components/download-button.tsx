import { useEffect, useRef, useState, type ReactNode } from "react";
import { LoaderCircle } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { copy, type Language } from "@/lib/i18n";
import { cn } from "@/lib/utils";

type DownloadButtonProps = Pick<ButtonProps, "className" | "variant"> & {
  href: string;
  language: Language;
  filename?: string;
  children: ReactNode;
};

export function DownloadButton({ href, language, filename = "", children, className, variant }: DownloadButtonProps) {
  // Native downloads do not expose progress to the page. Acknowledge the tap
  // briefly while leaving the browser in charge of the download and any retry.
  const [pressed, setPressed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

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
        <a href={href} download={filename} onClick={acknowledgeDownload}>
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
      <span role="status" className="sr-only">{pressed ? copy[language].processing : ""}</span>
    </>
  );
}
