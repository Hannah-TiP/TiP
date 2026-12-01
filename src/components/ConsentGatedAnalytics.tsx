'use client';

import { useEffect } from 'react';
import Script from 'next/script';
import { useCookieConsent } from '@/hooks/useCookieConsent';

export const GA_MEASUREMENT_ID = 'G-VGKTCPVRSK';

/** Remove the GA4 `_ga` / `_ga_<id>` cookies on this host and its parent domain. */
function clearGaCookies(): void {
  const names = document.cookie
    .split(';')
    .map((c) => c.split('=')[0]?.trim())
    .filter((n): n is string => !!n && (n === '_ga' || n.startsWith('_ga_')));
  const host = window.location.hostname;
  const parts = host.split('.');
  // GA sets its cookies on the registrable domain (e.g. `.travelinyourpocket.com`).
  const domains = ['', host, ...parts.slice(1).map((_, i) => `.${parts.slice(i + 1).join('.')}`)];
  for (const name of names) {
    for (const domain of domains) {
      document.cookie = `${name}=; Max-Age=0; path=/${domain ? `; domain=${domain}` : ''}`;
    }
  }
}

/**
 * Google Analytics 4, loaded only after the visitor accepts analytics cookies
 * (SMA-920). Before consent no GA script is requested and no `_ga*` cookie is
 * set. Withdrawing consent disables GA for the rest of the page and clears its
 * cookies; on the next page load the script is not requested at all.
 */
export default function ConsentGatedAnalytics() {
  const { analytics } = useCookieConsent();

  useEffect(() => {
    const flag = `ga-disable-${GA_MEASUREMENT_ID}` as const;
    (window as unknown as Record<string, boolean>)[flag] = !analytics;
    if (!analytics) clearGaCookies();
  }, [analytics]);

  if (!analytics) return null;

  return (
    <>
      <Script
        id="ga-gtag-src"
        src={`https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`}
        strategy="afterInteractive"
      />
      <Script id="google-analytics" strategy="afterInteractive">
        {`
          window.dataLayer = window.dataLayer || [];
          function gtag() { dataLayer.push(arguments); }
          gtag('js', new Date());
          gtag('config', '${GA_MEASUREMENT_ID}');
        `}
      </Script>
    </>
  );
}
