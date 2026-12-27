import { useEffect } from 'react';

/**
 * A full load looks for the address's anchor before a streamed part of the page is in place, and
 * then gives up. So the part goes there itself, unless the person has scrolled meanwhile.
 */
export function useLandOnAnchor(id: string): void {
  useEffect(() => {
    if (window.location.hash === `#${id}` && window.scrollY === 0) {
      document.getElementById(id)?.scrollIntoView();
    }
  }, [id]);
}
