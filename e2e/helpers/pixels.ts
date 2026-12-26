import type { Locator } from '@playwright/test';

export type Rgb = [number, number, number];

/** The color a part is drawn in, at a point given as shares of its width and height. */
export async function colorAt(part: Locator, across: number, down: number): Promise<Rgb> {
  const picture = (await part.screenshot()).toString('base64');
  return part.page().evaluate(
    async ([source, x, y]) => {
      const image = new Image();
      image.src = `data:image/png;base64,${source}`;
      await image.decode();
      const canvas = Object.assign(document.createElement('canvas'), {
        width: image.width,
        height: image.height,
      });
      const context = canvas.getContext('2d');
      context?.drawImage(image, 0, 0);
      const at = [Math.round(x * image.width), Math.round(y * image.height)] as const;
      const [r = 0, g = 0, b = 0] = context?.getImageData(...at, 1, 1).data ?? [];
      return [r, g, b];
    },
    [picture, across, down] as const,
  );
}

/** What fills a part, as its styles say. */
export const fillOf = (part: Locator): Promise<Rgb> =>
  part.evaluate((element) => {
    const [r = 0, g = 0, b = 0] = getComputedStyle(element).backgroundColor.match(/\d+/g) ?? [];
    return [Number(r), Number(g), Number(b)];
  });

/** How far two colors are apart, in the channel where they differ most. */
export const distance = (one: Rgb, other: Rgb): number =>
  Math.max(...one.map((part, at) => Math.abs(part - (other[at] ?? 0))));
