import { useEffect, useRef, useState } from 'react';

/** With one side this much longer than the other, a logo is a speck in a tab. */
const LONGEST = 1.5;

type Size = Pick<HTMLImageElement, 'naturalWidth' | 'naturalHeight'>;

/** Whether a logo is square enough to stand in for a tab icon of its own. */
export const fitsTab = ({ naturalWidth: width, naturalHeight: height }: Size): boolean =>
  width > 0 && height > 0 && Math.max(width, height) <= Math.min(width, height) * LONGEST;

/** Whether a logo is so wide, or so tall, that a small square shows a speck. Not when unsure. */
const isSpeck = (size: Size): boolean =>
  size.naturalWidth > 0 && size.naturalHeight > 0 && !fitsTab(size);

/** The logo when its size passes. Nothing until it is read, and when it cannot be. */
function useLogoOf(logo: string | null, passes: (size: Size) => boolean): string | null {
  const [passing, setPassing] = useState<string | null>(null);
  useEffect(() => {
    if (logo === null) {
      return undefined;
    }
    let current = true;
    const read = async () => {
      const image = new Image();
      image.src = logo;
      await image.decode();
      return passes(image);
    };
    void read()
      .catch(() => false)
      .then((does) => (current ? setPassing(does ? logo : null) : undefined));
    return () => {
      current = false;
    };
  }, [logo, passes]);
  return passing === logo ? logo : null;
}

/** The logo when the tab shows it, for a company without an icon. Nothing until it is read. */
export const useTabLogo = (logo: string | null): string | null => useLogoOf(logo, fitsTab);

/**
 * What stands for the company in a small square, as in the browser tab: its icon, or else its logo
 * unless that would be a speck there. Nothing when it has neither. The icon needs no script, so it
 * is there with the page. A logo alone stays until its size is known.
 */
export function useSquareMark(logo: string | null, icon: string | null): string | null {
  const speck = useLogoOf(logo, isSpeck);
  return icon ?? (speck === null ? logo : null);
}

const TRIES = 2;

/**
 * An icon that did not load is asked for once more, and then counts as none. Put `place` on its
 * picture: it can fail before the page listens, and then no event comes.
 */
export function useLoadedIcon(icon: string | null) {
  const [missed, setMissed] = useState({ icon, times: 0 });
  const times = missed.icon === icon ? missed.times : 0;
  const place = useRef<HTMLImageElement>(null);
  useEffect(() => {
    let current = true;
    const miss = () => (current ? setMissed({ icon, times: times + 1 }) : undefined);
    if (icon !== null && times < TRIES) {
      void place.current?.decode?.().catch(miss);
    }
    return () => {
      current = false;
    };
  }, [icon, times]);
  return {
    icon: times < TRIES ? icon : null,
    times,
    place,
    miss: () => setMissed({ icon, times: times + 1 }),
  };
}
