import type { Locator, Page } from '@playwright/test';

export type Rgb = [number, number, number];

/** A part of the window, in CSS px. */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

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

/** A picture drawn very small, so only its large parts count, not its words: one color for each dot. */
export async function dotsOf(page: Page, png: Buffer, width: number, height: number) {
  const all = await page.evaluate(
    async ([source, across, down]) => {
      const image = new Image();
      image.src = `data:image/png;base64,${source}`;
      await image.decode();
      const canvas = Object.assign(document.createElement('canvas'), {
        width: across,
        height: down,
      });
      const context = canvas.getContext('2d') as CanvasRenderingContext2D;
      context.imageSmoothingQuality = 'high';
      context.drawImage(image, 0, 0, across, down);
      return [...context.getImageData(0, 0, across, down).data];
    },
    [png.toString('base64'), width, height] as const,
  );
  return Array.from({ length: width * height }, (_, at): Rgb => {
    const [r = 0, g = 0, b = 0] = all.slice(at * 4);
    return [r, g, b];
  });
}

/** The colors in some parts of a picture of the window: for each, one color for every `size` px. */
export async function colorsIn(
  page: Page,
  png: Buffer,
  boxes: readonly Box[],
  size: number,
): Promise<Rgb[][]> {
  const all = await page.evaluate(
    async ([source, parts, step]) => {
      const image = new Image();
      image.src = `data:image/png;base64,${source}`;
      await image.decode();
      // A phone makes a page that is too wide for it smaller, and the picture with it.
      const scale = image.width / window.innerWidth;
      return parts.map((part) => {
        const at = [part.x, part.y, part.width, part.height].map((length) => length * scale);
        const [x, y, width, height] = at as [number, number, number, number];
        const across = Math.ceil(part.width / step);
        const down = Math.ceil(part.height / step);
        const canvas = Object.assign(document.createElement('canvas'), {
          width: across,
          height: down,
        });
        const context = canvas.getContext('2d') as CanvasRenderingContext2D;
        context.imageSmoothingQuality = 'high';
        context.drawImage(image, x, y, width, height, 0, 0, across, down);
        return [...context.getImageData(0, 0, across, down).data];
      });
    },
    [png.toString('base64'), boxes, size] as const,
  );
  return all.map((dots) =>
    Array.from({ length: dots.length / 4 }, (_, at): Rgb => {
      const [r = 0, g = 0, b = 0] = dots.slice(at * 4);
      return [r, g, b];
    }),
  );
}
