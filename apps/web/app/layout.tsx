import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'MAMAN HAIDAR — Digital asset OTC', template: '%s | MAMAN HAIDAR' },
  description: 'Buy and sell supported digital assets through a simple, guided and transparent process.',
  applicationName: 'MAMAN HAIDAR',
  icons: { icon: '/icon.svg' }
};

export const viewport: Viewport = { themeColor: '#0F3D2E' };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
