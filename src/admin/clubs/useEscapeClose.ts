import { useEffect, useRef } from 'react';

// Open layers (drawer, modals), last opened on top. Escape closes only the top one.
const layers: symbol[] = [];

/** Closes this layer on Escape when it is the topmost open drawer or modal. */
export function useEscapeClose(onClose: () => void) {
  const latest = useRef(onClose);
  latest.current = onClose;
  useEffect(() => {
    const id = Symbol('layer');
    layers.push(id);
    function onKey(e: KeyboardEvent) {
      if (e.key !== 'Escape' || layers[layers.length - 1] !== id) return;
      e.stopPropagation();
      latest.current();
    }
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      layers.splice(layers.indexOf(id), 1);
    };
  }, []);
}
