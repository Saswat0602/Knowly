import type { Metadata } from 'next';
import { Sonner } from 'oryn-ui/sonner';
import './globals.css';

export const metadata: Metadata = {
  title: 'Knowly - AI Knowledge Platform',
  description: 'Enterprise RAG, Document Intelligence & Agentic AI Platform',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen overflow-x-clip bg-background text-foreground antialiased selection:bg-zinc-700 selection:text-white">
        {children}
        <Sonner position="bottom-right" />
      </body>
    </html>
  );
}

