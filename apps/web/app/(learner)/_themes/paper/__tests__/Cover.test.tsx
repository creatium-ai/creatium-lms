import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { defaultPictureOf } from '../../../../admin/(shell)/courses/_cover/picture';
import { Cover } from '../Cover';

vi.mock('../../../../admin/(shell)/courses/_cover/defaults', () => ({
  DEFAULT_PICTURES: ['/one.webp', '/two.webp', '/three.webp'],
}));
afterEach(cleanup);

it('shows the picture the admin area shows for the same name, and says nothing itself', () => {
  const { container } = render(<Cover title="Fire safety at work" />);
  const picture = container.querySelector('img');
  expect(picture?.getAttribute('src')).toBe(defaultPictureOf('Fire safety at work'));
  expect(picture?.getAttribute('alt')).toBe('');
});
