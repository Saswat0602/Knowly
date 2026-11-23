import type { Metadata } from 'next';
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
      <body className="bg-zinc-950 text-zinc-100 antialiased selection:bg-blue-600 selection:text-white">
        {children}
      </body>
    </html>
  );
}

