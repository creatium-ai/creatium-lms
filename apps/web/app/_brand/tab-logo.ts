import { useEffect, useState } from 'react';

/** With one side this much longer than the other, a logo is a speck in a tab. */
const LONGEST = 1.5;

type Size = Pick<HTMLImageElement, 'naturalWidth' | 'naturalHeight'>;

/** Whether a logo is square enough to stand in for a tab icon of its own. */
export const fitsTab = ({ naturalWidth: width, naturalHeight: height }: Size): boolean =>
  width > 0 && height > 0 && Math.max(width, height) <= Math.min(width, height) * LONGEST;

/** The logo when the tab shows it, for a company without an icon. Nothing until it is read. */
export function useTabLogo(logo: string | null): string | null {
  const [fitting, setFitting] = useState<string | null>(null);
  useEffect(() => {
    if (logo === null) {
      return undefined;
    }
    let current = true;
    const read = async () => {
      const image = new Image();
      image.src = logo;
      await image.decode();
      return fitsTab(image);
    };
    void read()
      .catch(() => false)
      .then((fits) => (current ? setFitting(fits ? logo : null) : undefined));
    return () => {
      current = false;
    };
  }, [logo]);
  return fitting === logo ? logo : null;
}
