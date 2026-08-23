import type { Metadata, Viewport } from 'next'
import { Inter } from 'next/font/google'

import { Analytics } from '@/components/analytics'
import { ThemeScript } from '@/components/theme-script'
import { absoluteUrl, siteConfig } from '@/config/site'
import { siteOgImage } from '@/lib/og'

import './globals.css'

/**
 * One typeface, everywhere.
 *
 * Inter's variable file carries an `opsz` axis (14–32) as well as weight, so a
 * single download covers the whole site: text sizes get the optical cut with
 * open apertures and generous spacing, display sizes get the tighter one. The
 * `axes: ['opsz']` declaration is load-bearing, without it every
 * optical-size rule in globals.css silently does nothing.
 *
 * Weights are set on the variable axis rather than snapped to 400/600. The
 * in-between values (450, 500, 560) are the point of a variable font: 600 is
 * heavy enough at these sizes to read as a different voice.
 */
const inter = Inter({
  subsets: ['latin'],
  axes: ['opsz'],
  display: 'swap',
  variable: '--font-sans',
  preload: true,
})

export const metadata: Metadata = {
  metadataBase: new URL(siteConfig.url),
  title: {
    default: `${siteConfig.siteName} · ${siteConfig.description}`,
    template: `%s · ${siteConfig.siteName}`,
  },
  description: siteConfig.description,
  authors: [{ name: siteConfig.authorName, url: siteConfig.url }],
  creator: siteConfig.authorName,
  alternates: {
    canonical: '/',
    types: { 'application/rss+xml': absoluteUrl('/rss.xml') },
  },
  openGraph: {
    type: 'website',
    siteName: siteConfig.siteName,
    title: siteConfig.siteName,
    description: siteConfig.description,
    url: siteConfig.url,
    locale: 'en_US',
    images: [siteOgImage()],
  },
  twitter: {
    card: 'summary_large_image',
    title: siteConfig.siteName,
    description: siteConfig.description,
    images: [siteOgImage()],
    ...(siteConfig.twitterHandle ? { creator: siteConfig.twitterHandle } : {}),
  },
  robots: { index: true, follow: true },
}

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#faf8f3' },
    { media: '(prefers-color-scheme: dark)', color: '#141311' },
  ],
  width: 'device-width',
  initialScale: 1,
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang={siteConfig.locale}
      className={inter.variable}
      suppressHydrationWarning
    >
      <head>
        <ThemeScript />
        <link
          rel="alternate"
          type="application/rss+xml"
          title={siteConfig.siteName}
          href="/rss.xml"
        />
      </head>
      <body>
        {children}
        <Analytics />
      </body>
    </html>
  )
}
