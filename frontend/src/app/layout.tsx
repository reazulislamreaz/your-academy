import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { MetaPixel } from '@/components/analytics/meta-pixel';
import { Providers } from '@/components/providers';
import { fontVariableClassName } from '@/lib/fonts';
import './globals.css';

import { SITE_URL } from '@/lib/seo/site';

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#002050' },
  ],
};




export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),

  title: {
    default: 'Your Academy',
    template: '%s · Your Academy',
  },

  description: 'Modern MCQ learning for competitive exam success',

  verification: {
    google: 'yDL55Y7iQid6beDDLrrGzUsCvcIsKRgZkfZV7xAVWcE',
  },

  icons: {
    icon: [{ url: '/images/favicon.png', type: 'image/png' }],
    apple: '/images/apple-touch-icon.png',
  },
};


// export const metadata: Metadata = {
//   metadataBase: new URL(SITE_URL),
//   title: {
//     default: 'Your Academy',
//     template: '%s · Your Academy',
//   },
//   description: 'Modern MCQ learning for competitive exam success',
//   icons: {
//     icon: [{ url: '/images/favicon.png', type: 'image/png' }],
//     apple: '/images/apple-touch-icon.png',
//   },
// };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="bn"
      data-scroll-behavior="smooth"
      className={`h-full ${fontVariableClassName}`}
    >
      <body className="flex min-h-dvh flex-col font-sans antialiased">
        <a href="#main-content" className="skip-to-content">
          Skip to main content
        </a>
        <Providers>
          {children}
          <MetaPixel />
        </Providers>
      </body>
    </html>
  );
}
