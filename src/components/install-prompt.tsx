import { useEffect, useState } from "react";
import { useRouterState } from "@tanstack/react-router";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { copy, languageFromPath } from "@/lib/i18n";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

/**
 * Shows the browser's own install flow when the device offers one. The button
 * stays hidden on desktops that never fire the event and once the app is
 * already installed, so it never leaves a dead control in the header.
 */
export function InstallPrompt() {
  const pathname = useRouterState({ select: state => state.location.pathname });
  const t = copy[languageFromPath(pathname)];
  const [promptEvent, setPromptEvent] = useState<InstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (standalone) setInstalled(true);

    function onPrompt(event: Event) {
      event.preventDefault();
      setPromptEvent(event as InstallPromptEvent);
    }
    function onInstalled() {
      setInstalled(true);
      setPromptEvent(null);
    }

    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (installed || !promptEvent) return null;

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="h-9 shrink-0 gap-1.5 px-2 text-foreground transition active:scale-[0.96]"
      aria-label={t.install}
      title={t.install}
      onClick={async () => {
        const event = promptEvent;
        setPromptEvent(null);
        await event.prompt();
        await event.userChoice;
      }}
    >
      <Download className="size-4" aria-hidden="true" />
      <span className="hidden sm:inline">{t.install}</span>
    </Button>
  );
}
