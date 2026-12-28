import { useEffect, useState } from 'react';

const EDGE = 64;

/** Read in the browser: the logo goes nowhere for this. */
async function pixelsOf(address: string): Promise<[ArrayLike<number>, number]> {
  const image = new Image();
  image.src = address;
  await image.decode();
  const canvas = document.createElement('canvas');
  const scale = EDGE / Math.max(image.width, image.height, 1);
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const pen = canvas.getContext('2d', { willReadFrequently: true });
  if (pen === null) {
    return [[], 0];
  }
  pen.drawImage(image, 0, 0, canvas.width, canvas.height);
  return [pen.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width];
}

/**
 * What `from` finds in the logo's pixels. `none` while it is read, when there is no logo, and when
 * it cannot be read. Both must stay the same from one draw to the next.
 */
export function useFromLogo<Found>(
  logo: string | null,
  from: (pixels: ArrayLike<number>, width: number) => Found,
  none: Found,
): Found {
  const [found, setFound] = useState<{ logo: string; value: Found } | null>(null);
  useEffect(() => {
    if (logo === null) {
      return undefined;
    }
    let current = true;
    void pixelsOf(logo)
      .then(([pixels, width]) => from(pixels, width))
      .catch(() => none)
      .then((value) => (current ? setFound({ logo, value }) : undefined));
    return () => {
      current = false;
    };
  }, [logo, from, none]);
  return found?.logo === logo ? found.value : none;
}
