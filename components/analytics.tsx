import Script from 'next/script'

import { siteConfig } from '@/config/site'

/**
 * Privacy-friendly analytics, or nothing at all.
 *
 * Both options are cookieless and collect no personal data. Neither is
 * loaded unless its environment variable is set, so the default build ships
 * zero third-party JavaScript. Adding a different provider means editing
 * only this file.
 */
export function Analytics() {
  const { plausibleDomain, plausibleHost, umamiWebsiteId, umamiHost } =
    siteConfig.analytics

  if (plausibleDomain) {
    return (
      <Script
        defer
        src={`${plausibleHost}/js/script.js`}
        data-domain={plausibleDomain}
        strategy="afterInteractive"
      />
    )
  }

  if (umamiWebsiteId) {
    return (
      <Script
        defer
        src={`${umamiHost}/script.js`}
        data-website-id={umamiWebsiteId}
        strategy="afterInteractive"
      />
    )
  }

  return null
}
