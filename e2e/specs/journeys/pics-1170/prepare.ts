// Makes policies and joining settings straight in the mock API, so each picture is quick to reach.
import { randomUUID } from 'node:crypto';
import type { APIRequestContext } from '@playwright/test';
import type { CompanyPolicy, NewCompanyPolicyBody, PageDoc } from '@open-lms/contracts';
import { expect } from '../../../fixtures/learner';
import { COURSES } from '../../../mock-api/courses-data';
import { MOCK_API_PORT } from '../../../mock-api/personas';

export const LOOKS = [
  { look: 'atlas', theme: 'atlas' },
  { look: 'room', theme: 'studio' },
] as const;
export const TITLE = 'Handling price objections';
export const POLICY = 'Code of conduct';

export interface Api {
  request: APIRequestContext;
  /** Of the person who does it. */
  token: string;
}

async function send<T>({ request, token }: Api, method: string, path: string, data: object) {
  const answer = await request.fetch(`http://localhost:${MOCK_API_PORT}${path}`, {
    method,
    headers: { authorization: `Bearer ${token}` },
    data,
  });
  expect(answer.ok(), `${method} ${path}`).toBe(true);
  return (answer.status() === 204 ? null : await answer.json()) as T;
}

const words = (text: string) => ({ type: 'text' as const, text });
const line = (text: string) => ({ type: 'paragraph' as const, content: [words(text)] });
const POINTS = [
  'Speak up when something is not right.',
  'Keep what customers tell you private.',
  'Ask your manager before you accept a gift.',
];
const WORDS: PageDoc = {
  type: 'doc',
  content: [
    { type: 'heading', attrs: { level: 2 }, content: [words('How we work')] },
    line('We treat each other, our customers and our suppliers fairly and with respect.'),
    {
      type: 'bulletList',
      content: POINTS.map((text) => ({ type: 'listItem' as const, content: [line(text)] })),
    },
  ],
};

export const publishPolicy = (
  api: Api,
  change: Partial<NewCompanyPolicyBody> = {},
): Promise<CompanyPolicy> =>
  send<CompanyPolicy>(api, 'POST', '/company-policies', {
    title: POLICY,
    content: { kind: 'page', doc: WORDS },
    mustAccept: true,
    publish: true,
    key: randomUUID(),
    ...change,
  });

export const acceptPolicy = (api: Api, { id, version }: CompanyPolicy): Promise<null> =>
  send<null>(api, 'POST', `/me/company-policies/${id}/accept`, { version });

/** New words that whoever accepted the last ones need not accept. */
export const changeWords = (api: Api, policy: CompanyPolicy): Promise<CompanyPolicy> =>
  send<CompanyPolicy>(api, 'PUT', `/company-policies/${policy.id}`, {
    title: policy.title,
    content: {
      kind: 'page',
      doc: { ...WORDS, content: [...WORDS.content, line('Questions? Ask the people team.')] },
    },
    mustAccept: true,
    publish: true,
    revision: policy.revision,
    acceptAgain: false,
  });

/** Lets everyone find and join a course. */
export const offer = (api: Api, courseId: string = COURSES.link): Promise<unknown> =>
  send(api, 'PUT', `/courses/${courseId}/catalog`, { enabled: true, was: false });

/** Lets only people with the code join, and answers the code. The course is not listed. */
export async function offerWithCode(api: Api): Promise<string> {
  const { code } = await send<{ code: { text: string } }>(
    api,
    'PUT',
    `/courses/${COURSES.link}/catalog`,
    { enabled: false, was: false, code: { until: null, listed: false } },
  );
  return code.text;
}

export const setRules = (
  api: Api,
  rules: { askFirst: boolean; places: number | null },
): Promise<unknown> =>
  send(api, 'PUT', `/courses/${COURSES.link}/join-rules`, {
    ...rules,
    was: { askFirst: false, places: null },
  });

/** Joins, asks or waits, as the course has it. */
export const join = (api: Api): Promise<unknown> =>
  send(api, 'PUT', `/me/catalog/${COURSES.link}`, {});
