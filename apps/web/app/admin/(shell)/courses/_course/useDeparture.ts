import { useHasLeft } from '../../../../_ui/useHasLeft';
import { adminNavigationVersion } from '../../../_ui/navigation-intent';

/** Captures the page at the start of a write, before an independent navigation may begin. */
export function useDeparture(): () => () => boolean {
  const hasLeft = useHasLeft();
  return () => {
    const version = adminNavigationVersion();
    return () => hasLeft.current || version !== adminNavigationVersion();
  };
}
