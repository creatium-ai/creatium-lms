import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BrandLogo } from '../BrandLogo';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('the logo beside the menu', () => {
  const brand = { logo: 'Example', picture: null, owner: '' };

  it('is the book and the name when nothing of its own is set', () => {
    const { container } = render(<BrandLogo brand={{ ...brand, isDefault: true }} />);
    expect(container.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    expect(container.textContent).toBe('Example');
  });

  it('is the name alone when it is set', () => {
    const { container } = render(<BrandLogo brand={brand} />);
    expect(container.querySelector('svg')).toBeNull();
    expect(container.textContent).toBe('Example');
  });

  it('is the picture of a company, also where no name is set', () => {
    const { container } = render(
      <BrandLogo brand={{ ...brand, picture: '/own.png', isDefault: true }} />,
    );
    expect(container.querySelector('svg')).toBeNull();
    expect(container.querySelector('img')?.alt).toBe('Example');
  });
});

describe('the shape of a logo', () => {
  const brand = { logo: 'Example', picture: '/own.png', owner: '' };
  const isWide = (width: number, height: number, beforeThePage = false) => {
    const image = HTMLImageElement.prototype;
    vi.spyOn(image, 'naturalWidth', 'get').mockReturnValue(width);
    vi.spyOn(image, 'naturalHeight', 'get').mockReturnValue(height);
    vi.spyOn(image, 'complete', 'get').mockReturnValue(beforeThePage);
    const logo = render(<BrandLogo brand={brand} />).container.querySelector('img');
    if (!beforeThePage) {
      fireEvent.load(logo as HTMLImageElement);
    }
    return logo?.hasAttribute('data-wide');
  };

  it.each([
    ['wide', 640, 200, true],
    ['twice as wide as tall', 100, 50, true],
    ['square', 200, 200, false],
    ['tall', 100, 300, false],
    ['of no size', 0, 0, false],
  ])('is told apart once it has loaded: %s', (_name, width, height, wide) => {
    expect(isWide(width, height)).toBe(wide);
  });

  it('is also known when it loaded before the page listened', () => {
    expect(isWide(640, 200, true)).toBe(true);
  });
});

describe('the tile under a logo', () => {
  const brand = { logo: 'Example', picture: '/own.png', owner: '' };
  /** What the browser reads from the picture: one color all over. None: it cannot be read. */
  const drawnIn = (color: [number, number, number] | null) => {
    vi.stubGlobal(
      'Image',
      class {
        width = 2;
        height = 2;
        src = '';
        decode = () => (color ? Promise.resolve() : Promise.reject(new Error('unreadable')));
      },
    );
    const data = Array.from({ length: 4 }, () => [...(color ?? [0, 0, 0]), 255]).flat();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage: () => undefined,
      getImageData: () => ({ data }),
    } as unknown as CanvasRenderingContext2D);
    return render(<BrandLogo brand={brand} />).container.querySelector('img') as HTMLImageElement;
  };
  const read = () => new Promise((done) => setTimeout(done, 20));
  afterEach(() => vi.unstubAllGlobals());

  it('is marked for a logo that is dark itself', async () => {
    const logo = drawnIn([20, 33, 61]);
    await waitFor(() => expect(logo.hasAttribute('data-on-light')).toBe(true));
  });

  it.each([
    ['a white one', [255, 255, 255] as [number, number, number]],
    ['one the browser may not read', null],
  ])('is not marked for %s', async (_name, color) => {
    const logo = drawnIn(color);
    await read();
    expect(logo.hasAttribute('data-on-light')).toBe(false);
  });
});
