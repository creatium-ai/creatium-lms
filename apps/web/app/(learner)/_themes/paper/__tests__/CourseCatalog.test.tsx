import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CourseCatalog } from '../CourseCatalog';

const course = {
  id: '966ecded-d603-45cc-9cbb-75f1df44e182',
  title: 'Customer conversations',
  category: 'Sales',
  description: 'Help buyers make decisions.',
  coverPhoto: null,
};

const search = (value: string) =>
  fireEvent.change(screen.getByRole('searchbox'), { target: { value } });
const click = () => fireEvent.click(screen.getByRole('button'));
afterEach(cleanup);

describe('the learner catalog', () => {
  it('shows nothing without an eligible course', () => {
    const { container } = render(<CourseCatalog courses={[]} enroll={vi.fn()} />);
    expect(container.childElementCount).toBe(0);
  });

  it('finds titles, categories and descriptions', () => {
    render(<CourseCatalog courses={[course]} enroll={vi.fn()} />);
    for (const term of [' CUSTOMer ', 'sales', 'buyers']) {
      search(term);
      expect(screen.getByRole('button', { name: 'Enroll in Customer conversations' })).toBeTruthy();
    }
    search('paper');
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByRole('status').textContent).toMatch(/No matches/);
  });

  it.each(['joined', 'already_enrolled'] as const)(
    'keeps a %s course openable after filtering',
    async (result) => {
      const enroll = vi.fn(async () => result);
      render(<CourseCatalog courses={[course]} enroll={enroll} />);
      click();
      click();
      expect(enroll).toHaveBeenCalledOnce();
      expect(enroll).toHaveBeenCalledWith(course.id);
      await screen.findByRole('link');
      search('other');
      search('');
      expect(screen.getByRole('link').getAttribute('href')).toBe('/courses/' + course.id);
    },
  );

  it('lets the learner retry after a network error', async () => {
    const enroll = vi.fn().mockRejectedValueOnce(new Error()).mockResolvedValueOnce('joined');
    render(<CourseCatalog courses={[course]} enroll={enroll} />);
    click();
    await screen.findByRole('alert');
    click();
    expect(await screen.findByRole('link')).toBeTruthy();
    expect(enroll).toHaveBeenCalledTimes(2);
  });

  it('does not offer to open a course that is no longer available', async () => {
    const enroll = vi.fn(async () => 'unavailable' as const);
    render(<CourseCatalog courses={[course]} enroll={enroll} />);
    click();
    expect((await screen.findByRole('status')).textContent).toMatch(/no longer available/);
    expect(screen.queryByRole('link')).toBeNull();
  });
});
