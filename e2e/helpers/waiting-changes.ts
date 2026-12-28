import type { PageDoc, WaitingChange } from '@open-lms/contracts';
import type { APIRequestContext } from '@playwright/test';
import { controlCourses } from './courses-api';

const ASKED = {
  askedBy: 'Asha Rao',
  assistant: 'claude',
  askedAt: '2026-01-05T09:00:00.000Z',
} as const;

const pageOf = (...lines: string[]): PageDoc => ({
  type: 'doc',
  content: lines.map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })),
});

/** The details in other words: the course is changed for real once it is applied. */
export const NEW_DETAILS: WaitingChange = {
  ...ASKED,
  id: '66666666-6666-4666-8666-000000000001',
  kind: 'details',
  name: 'Everything about the product',
  shown: {
    before: { title: 'Everything about the product', objectives: [] },
    after: {
      title: 'The product in one week',
      objectives: ['Name the three plans', 'Answer the five usual questions'],
    },
  },
};

/** A page written anew. */
export const NEW_PAGE: WaitingChange = {
  ...ASKED,
  id: '66666666-6666-4666-8666-000000000002',
  assistant: 'chatgpt',
  kind: 'page',
  name: 'Which plan fits',
  shown: {
    before: {
      page: pageOf(
        'There are three plans. Each has its own price, and what is in it differs.',
        'Ask how many people will use it, then look at the table.',
      ),
    },
    after: {
      page: pageOf(
        'Three questions lead to the right plan.',
        'How many people will use it? Do they need reports? Who signs in, and how?',
        'With up to 20 people and no reports, start with the smallest plan.',
      ),
    },
  },
};

/** The course was changed after it was read, so there is nothing to show beside each other. */
export const OUTDATED: WaitingChange = {
  ...ASKED,
  id: '66666666-6666-4666-8666-000000000003',
  kind: 'new_module',
  name: 'Questions and answers',
  shown: null,
};

/** An assistant asks for changes of a course. */
export const askFor = (
  request: APIRequestContext,
  token: string,
  id: string,
  ...changes: WaitingChange[]
): Promise<void> => controlCourses(request, token, { op: 'ask', id, changes });
