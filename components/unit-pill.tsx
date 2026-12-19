'use client';

import {useEffect, useState, type RefObject} from 'react';
import {watchValuePress} from '@/lib/value-press';

export function UnitPill({rootRef}: {rootRef: RefObject<HTMLElement | null>}) {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    return watchValuePress(root, setText);
  }, [rootRef]);

  return <div role="status" aria-live="polite" aria-atomic="true" className="unit-pill" data-visible={text !== null}>
    {text}
  </div>;
}
