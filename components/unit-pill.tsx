'use client';

import {useEffect, useState, type RefObject} from 'react';
import {watchValuePress} from '@/lib/value-press';

export function UnitPill({rootRef}: {rootRef: RefObject<HTMLElement | null>}) {
  const [pill, setPill] = useState({text:'', visible:false});
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    return watchValuePress(root, text => setPill(previous => ({
      text: text ?? previous.text,
      visible: text !== null,
    })));
  }, [rootRef]);

  return <div role="status" aria-live="polite" aria-atomic="true" className="unit-pill" data-visible={pill.visible}>
    <span aria-hidden={!pill.visible}>{pill.text}</span>
  </div>;
}
