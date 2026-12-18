'use client';

import { useEffect, useRef } from 'react';

export function usePoll(tick: () => void, ms = 10000, enabled = true) {
  const saved = useRef(tick);
  useEffect(() => {
    saved.current = tick;
  }, [tick]);

  useEffect(() => {
    if (!enabled) return;
    const id = setInterval(() => {
      if (!document.hidden) {
        saved.current();
      }
    }, ms);
    return () => clearInterval(id);
  }, [ms, enabled]);
}
