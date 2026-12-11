import { fetchPublicWidgetInfo } from '@/services/knowledge-base.service';
import { PublicWidgetChat } from '@/components/widget/public-widget-chat';
import { KnowlyLogo } from '@/components/studio/knowly-logo';

interface WidgetPageProps {
  params: Promise<{ shareToken: string }>;
}

export default async function PublicWidgetPage({ params }: WidgetPageProps) {
  const { shareToken } = await params;
  const info = await fetchPublicWidgetInfo(shareToken);

  if (!info) {
    return (
      <main className="h-screen w-screen bg-[#090A0F] text-zinc-200 flex flex-col items-center justify-center p-6 text-center space-y-3">
        <KnowlyLogo className="h-9 w-9" />
        <h1 className="text-base font-semibold text-white">Widget Unavailable</h1>
        <p className="text-xs text-zinc-400 max-w-sm">
          This shared knowledge base link is invalid or its public access token has been revoked.
        </p>
      </main>
    );
  }

  return <PublicWidgetChat shareToken={shareToken} info={info} />;
}

