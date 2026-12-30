import { expect, it, vi } from 'vitest';
import { learnersLink } from '../../_lms/learners-link';
import { phoneHome } from '../home';

vi.mock('../../_lms/learners-link', () => ({ learnersLink: vi.fn() }));

it.each([
  [
    'the learner page of a company',
    'https://learn.example.org/acme',
    'https://learn.example.org/acme/learner',
  ],
  [
    'the learner page of one',
    'https://learn.example.org/learner',
    'https://learn.example.org/learner',
  ],
  ['none where a phone cannot get to', 'http://localhost:3000/learner', null],
  ['none when the address could not be read', null, null],
])('gives %s', async (_name, link, home) => {
  vi.mocked(learnersLink).mockResolvedValue(link);
  expect(await phoneHome()).toBe(home);
});
