import { createFileRoute } from '@tanstack/react-router';
import { DownloaderPage } from '@/components/downloader-page';
import { downloaderHead } from '@/lib/i18n';
export const Route = createFileRoute('/pt_/facebook-private-downloader')({
  head: () => downloaderHead('pt', 'private'),
  component: () => <DownloaderPage language="pt" defaultMode="private" />,
});
