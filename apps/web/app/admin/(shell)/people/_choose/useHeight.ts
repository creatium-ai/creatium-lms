import { useCallback, useState } from 'react';

/** How tall an element is, as it is now drawn. Zero until there is one to watch. */
export function useHeight() {
  const [height, setHeight] = useState(0);
  const ref = useCallback((node: HTMLElement | null) => {
    if (!node || typeof ResizeObserver === 'undefined') {
      return;
    }
    const watch = new ResizeObserver(() => setHeight(node.offsetHeight));
    watch.observe(node, { box: 'border-box' });
    return () => watch.disconnect();
  }, []);
  return { height, ref };
}
