import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import './globals.css';
import Header from './(components)/Header/page';
import Footer from './(components)/Footer/page';
import AuthProvider from './auth-provider';

const geistSans = localFont({
  src: './fonts/GeistVF.woff',
  variable: '--font-geist-sans',
  weight: '100 900',
});
const geistMono = localFont({
  src: './fonts/GeistMonoVF.woff',
  variable: '--font-geist-mono',
  weight: '100 900',
});

export const metadata: Metadata = {
  title: 'Local Government',
  description:
    'Засоби та застосунки для роботи у старостинському окрузі Куликовичі',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  
  return (
    <html lang="en">
        <link
          rel="preload"
          href="/depositphotos-cropped.png"
          as="image"
          type="image/png"
        />
        <body className={`${geistSans.variable} ${geistMono.variable}`}>
          <AuthProvider>
            <Header />
            {children}
            <Footer />
          </AuthProvider>
        </body>
      </html>
  );
}
