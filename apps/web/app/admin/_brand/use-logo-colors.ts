import { useEffect, useState } from 'react';
import { colorsIn } from './logo-colors';

const EDGE = 64;
const NONE: readonly string[] = [];

/** Read in the browser: the logo goes nowhere for this. */
async function read(address: string): Promise<readonly string[]> {
  const image = new Image();
  image.src = address;
  await image.decode();
  const canvas = document.createElement('canvas');
  const scale = EDGE / Math.max(image.width, image.height, 1);
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const pen = canvas.getContext('2d', { willReadFrequently: true });
  if (pen === null) {
    return NONE;
  }
  pen.drawImage(image, 0, 0, canvas.width, canvas.height);
  return colorsIn(pen.getImageData(0, 0, canvas.width, canvas.height).data);
}

/** The logo's own colors, or none while it is read, when it has none, and when it cannot be read. */
export function useLogoColors(logo: string | null): readonly string[] {
  const [found, setFound] = useState<{ logo: string; colors: readonly string[] } | null>(null);
  useEffect(() => {
    if (logo === null) {
      return undefined;
    }
    let current = true;
    void read(logo)
      .catch(() => NONE)
      .then((colors) => (current ? setFound({ logo, colors }) : undefined));
    return () => {
      current = false;
    };
  }, [logo]);
  return found?.logo === logo ? found.colors : NONE;
}
