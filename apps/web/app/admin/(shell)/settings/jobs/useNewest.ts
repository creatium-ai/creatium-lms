import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

const MINUTE = 60_000;
/** Reading again renews the sign-in, so a page that nobody uses has to stop. */
const IN_USE = 5 * MINUTE;
const SIGNS = ['keydown', 'pointerdown', 'pointermove', 'wheel', 'focus'] as const;

function onActivity(used: () => void) {
  const quiet = { passive: true };
  SIGNS.forEach((sign) => window.addEventListener(sign, used, quiet));
  document.addEventListener('visibilitychange', used);
  return () => {
    SIGNS.forEach((sign) => window.removeEventListener(sign, used));
    document.removeEventListener('visibilitychange', used);
  };
}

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
    const tick = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastUsed < IN_USE) {
        read();
      } else {
        isWaiting = true;
      }
    };
    setNow(new Date());
    let timer = setInterval(tick, MINUTE);
    const unsubscribe = onActivity(() => {
      if (document.visibilityState !== 'visible') {
        return;
      }
      // A suspended tab can miss every tick, including the one that sets isWaiting.
      const now = Date.now();
      const resume = isWaiting || now - lastUsed >= IN_USE;
      lastUsed = now;
      if (resume) {
        clearInterval(timer);
        timer = setInterval(tick, MINUTE);
        read();
      }
    });
    return () => {
      clearInterval(timer);
      unsubscribe();
    };
  }, [router]);
  return now;
}
