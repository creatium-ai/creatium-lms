import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

const MINUTE = 60_000;
/** Reading again renews the sign-in, so a page that nobody uses has to stop. */
const IN_USE = 5 * MINUTE;
const SIGNS = ['keydown', 'pointerdown', 'pointermove', 'wheel', 'focus'] as const;

/**
 * Asks for the newest results every minute while somebody uses the page, also after a try that
 * failed. Somebody who comes back gets the newest at once.
 */
export function useNewest(): Date | null {
  const router = useRouter();
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    let lastUsed = Date.now();
    let isWaiting = false;
    const read = () => {
      isWaiting = false;
      setNow(new Date());
      router.refresh();
    };
    const used = () => {
      if (document.visibilityState !== 'visible') {
        return;
      }
      lastUsed = Date.now();
      if (isWaiting) {
        read();
      }
    };
    const tick = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastUsed < IN_USE) {
        read();
      } else {
        isWaiting = true;
      }
    };
    setNow(new Date());
    const timer = setInterval(tick, MINUTE);
    const quiet = { passive: true };
    SIGNS.forEach((sign) => window.addEventListener(sign, used, quiet));
    document.addEventListener('visibilitychange', used);
    return () => {
      clearInterval(timer);
      SIGNS.forEach((sign) => window.removeEventListener(sign, used));
      document.removeEventListener('visibilitychange', used);
    };
  }, [router]);
  return now;
}
