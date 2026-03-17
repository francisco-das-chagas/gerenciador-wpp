import type { Metadata } from 'next';
import { DM_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';
import { AuthProvider } from '../lib/auth/auth-context';
import { DailyAnalysisNotification } from '../components/notifications/DailyAnalysisNotification';

const dmSans = DM_Sans({
  subsets: ['latin'],
  variable: '--font-dm-sans',
  display: 'swap',
  weight: ['300', '400', '500', '600', '700'],
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
  weight: ['400', '500'],
});

export const metadata: Metadata = {
  title: 'Atlas Chat',
  description: 'Gestao inteligente de atendimento via WhatsApp Business',
  icons: {
    icon: '/logo-atlas-chat.jpg',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="pt-BR" className={`${dmSans.variable} ${jetbrainsMono.variable}`}>
      <body className="min-h-screen bg-dark-bg text-dark-text antialiased font-sans">
        <AuthProvider>
          <DailyAnalysisNotification />
          {children}
        </AuthProvider>
      </body>
    </html>
  );
}
