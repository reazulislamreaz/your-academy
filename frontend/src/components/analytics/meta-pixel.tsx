'use client';

import { useQuery } from '@tanstack/react-query';
import { usePathname, useSearchParams } from 'next/navigation';
import { Suspense, useEffect } from 'react';
import {
  disableMetaPixel,
  flushMetaPixelBuffer,
  initMetaPixel,
  isMetaPixelExcludedPath,
  isValidMetaPixelId,
  resetMetaPageView,
  trackMetaPageView,
} from '@/lib/analytics/meta-pixel';
import { getAccessConfig } from '@/lib/api/billing';

/**
 * Meta Pixel loader, mounted once in the root layout. The Pixel ID comes from the public
 * access config (Admin → Paid system). No / invalid ID → nothing is loaded. `/admin/*` never
 * loads or tracks anything. Renders no markup.
 */
export function MetaPixel() {
  // useSearchParams needs a Suspense boundary so static pages still prerender.
  return (
    <Suspense fallback={null}>
      <MetaPixelTracker />
    </Suspense>
  );
}

function MetaPixelTracker() {
  const pathname = usePathname();
  const search = useSearchParams()?.toString() ?? '';
  // Same key as the billing views, so the config is fetched once and shared.
  const config = useQuery({ queryKey: ['access-config'], queryFn: getAccessConfig });
  const rawId = config.data?.metaPixelId;
  const pixelId = isValidMetaPixelId(rawId) ? rawId : null;
  const settled = config.isSuccess || config.isError;

  useEffect(() => {
    if (!settled) return;
    // Tracking off (no ID, invalid ID, or config unavailable): drop anything buffered.
    if (!pixelId) disableMetaPixel();
  }, [settled, pixelId]);

  useEffect(() => {
    if (!pixelId) return;
    if (isMetaPixelExcludedPath(pathname)) {
      resetMetaPageView();
      return;
    }
    // First public page: loads the script + init. Later calls are no-ops.
    if (!initMetaPixel(pixelId)) return;
    // Exactly one PageView per path + query (first load included; repeats are skipped).
    trackMetaPageView(`${pathname}?${search}`);
    // Then anything a page fired before the Pixel was ready (e.g. Purchase on a fast result).
    flushMetaPixelBuffer();
  }, [pixelId, pathname, search]);

  return null;
}
