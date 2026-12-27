import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Jogos de Baralho',
  description: 'Os jogos de baralho que eu nunca encontrava online para jogar.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
