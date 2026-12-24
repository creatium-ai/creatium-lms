import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { BrandLogo } from '../BrandLogo';

afterEach(cleanup);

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
