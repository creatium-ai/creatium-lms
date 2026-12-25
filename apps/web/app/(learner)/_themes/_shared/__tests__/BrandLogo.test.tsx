import { cleanup, fireEvent, render } from '@testing-library/react';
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
