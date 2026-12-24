import { MakerProvider } from '@open-lms/maker-ui';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ListSearch } from '../ListSearch';

const onQuery = vi.fn();

afterEach(() => {
  cleanup();
  onQuery.mockReset();
});

const field = (query: string | null) => (
  <MakerProvider>
    <ListSearch
      query={query}
      onQuery={onQuery}
      label="Search"
      placeholder="Search"
      maxLength={200}
    />
  </MakerProvider>
);

const box = () => screen.getByRole<HTMLInputElement>('searchbox', { name: 'Search' });

async function type(text: string, asked: string) {
  await userEvent.type(box(), text);
  await waitFor(() => expect(onQuery).toHaveBeenLastCalledWith(asked));
}

describe('ListSearch', () => {
  it('keeps what was typed when the answer to an older search arrives late', async () => {
    const { rerender } = render(field(null));
    await type('rao', 'rao');
    await type('u', 'raou');
    rerender(field('rao'));
    expect(box().value).toBe('raou');
    rerender(field('raou'));
    expect(box().value).toBe('raou');
  });

  it('follows Back to an earlier search once every answer is in', async () => {
    const { rerender } = render(field(null));
    await type('rao', 'rao');
    await type('u', 'raou');
    rerender(field('raou'));
    rerender(field('rao'));
    expect(box().value).toBe('rao');
  });
});
