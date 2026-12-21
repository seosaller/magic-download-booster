import { createFileRoute } from '@tanstack/react-router';
import { DownloaderPage } from '@/components/downloader-page';
import { downloaderHead } from '@/lib/i18n';
export const Route = createFileRoute('/id_/facebook-private-downloader')({
  head: () => downloaderHead('id', 'private'),
  component: () => <DownloaderPage language="id" defaultMode="private" />,
});
