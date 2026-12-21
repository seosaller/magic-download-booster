import { createFileRoute } from '@tanstack/react-router';
import { DownloaderPage } from '@/components/downloader-page';
import { downloaderHead } from '@/lib/i18n';
export const Route = createFileRoute('/en_/facebook-private-downloader')({
  head: () => downloaderHead('en', 'private'),
  component: () => <DownloaderPage language="en" defaultMode="private" />,
});
