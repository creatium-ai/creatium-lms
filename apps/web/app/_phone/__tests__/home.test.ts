import { expect, it, vi } from 'vitest';
import { learnersLink } from '../../_lms/learners-link';
import { phoneHome } from '../home';

vi.mock('../../_lms/learners-link', () => ({ learnersLink: vi.fn() }));

it.each([
  ['the address of a company', 'https://learn.example.org/acme', 'https://learn.example.org/acme'],
  // The app opens an LMS from its first page, not from a page inside it.
  ['the site of one company', 'https://learn.example.org/learner', 'https://learn.example.org/'],
  ['none where a phone cannot get to', 'http://localhost:3000/learner', null],
  ['none when the address could not be read', null, null],
])('gives %s', async (_name, link, home) => {
  vi.mocked(learnersLink).mockResolvedValue(link);
  expect(await phoneHome()).toBe(home);
});
