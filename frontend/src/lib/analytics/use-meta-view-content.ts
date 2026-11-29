'use client';

import { useEffect, useRef } from 'react';
import { trackMetaEvent, type MetaEventParams } from './meta-pixel';

/**
 * Sends one ViewContent per `key` while the component stays mounted (StrictMode-safe).
 * Pass `key = null` until the content has actually loaded.
 */
export function useMetaViewContent(key: string | null, params: MetaEventParams): void {
  const sentFor = useRef<string | null>(null);

  useEffect(() => {
    // `params` is a fresh object each render; the key guard keeps this to one send per key.
    if (!key || sentFor.current === key) return;
    sentFor.current = key;
    trackMetaEvent('ViewContent', params);
  }, [key, params]);
}
