import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'MAMAN HAIDAR — Digital asset OTC', template: '%s | MAMAN HAIDAR' },
  description: 'Buy and sell supported digital assets through a simple, guided and transparent process.',
  applicationName: 'MAMAN HAIDAR',
  themeColor: '#0F3D2E',
  icons: { icon: '/icon.svg' }
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
