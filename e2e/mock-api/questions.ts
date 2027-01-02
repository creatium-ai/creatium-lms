// The question bank of the mock API: the same paths, permission, statuses and shapes as the real one
// (apps/api/src/routes/questions.ts). Each access token has its own copy.
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { AddQuestionBody, SaveQuestionBody, type Question } from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import { permissionsNow, personaFailure, readJson, send, whoCalls } from './people.ts';

const PATH = '/questions';
const ONE = /^\/questions\/([^/]+)(?:\/(archive|restore))?$/;
const AT = '2026-12-14T09:00:00.000Z';
const option = (text: string, right = false) => ({ id: randomUUID(), text, right });

const sample = (): Question[] => {
  const base = { accepted: [], explanation: null, archivedAt: null, createdAt: AT, updatedAt: AT };
  return [
    {
      ...base,
      id: 'b41c0000-0000-4000-8000-000000000001',
      kind: 'single',
      text: 'A customer says the price is too high. What do you do first?',
      options: [option('Ask what they compare it with', true), option('Offer a discount')],
      explanation: 'You cannot answer a price before you know what it is compared with.',
      category: 'Sales',
    },
    {
      ...base,
      id: 'b41c0000-0000-4000-8000-000000000002',
      kind: 'true_false',
      text: 'You may prop a fire door open for a delivery.',
      options: [option('True'), option('False', true)],
      category: 'Safety',
    },
  ];
};

const banks = new Map<string, Question[]>();
const bankOf = (token: string): Question[] => {
  const known = banks.get(token) ?? sample();
  banks.set(token, known);
  return known;
};

const named = (category: string | null): string => category?.toLowerCase() ?? '';

/** The cursor of this mock is how many were read already. */
function pageOf(bank: readonly Question[], { searchParams }: URL): Answer {
  const search = searchParams.get('search')?.toLowerCase() ?? '';
  const category = searchParams.get('category');
  const ids = searchParams.get('ids')?.split(',');
  const fits = bank.filter(
    (one) =>
      (ids?.includes(one.id) ?? true) &&
      (ids !== undefined ||
        (one.archivedAt !== null) === (searchParams.get('archived') === 'true')) &&
      one.text.toLowerCase().includes(search) &&
      (category === null || named(one.category) === named(category)),
  );
  const from = Number(searchParams.get('cursor') ?? 0);
  const to = from + Number(searchParams.get('limit') ?? 25);
  const categories = [...new Set(bank.flatMap((one) => one.category ?? []))].sort();
  const nextCursor = to < fits.length ? String(to) : null;
  const items = fits.slice(from, to);
  return { status: 200, body: { items, nextCursor, total: fits.length, categories } };
}

const written = (values: Omit<AddQuestionBody, 'key'>) => ({
  ...values,
  options: values.options.map((one) => ({ ...one, id: one.id ?? randomUUID() })),
  explanation: values.explanation || null,
  category: values.category || null,
});

function add(token: string, raw: unknown): Answer {
  const body = AddQuestionBody.safeParse(raw);
  if (!body.success) {
    return failure('validation_failed');
  }
  const { key: id = randomUUID(), ...values } = body.data;
  const bank = bankOf(token);
  const before = bank.find((one) => one.id === id);
  if (before) {
    return { status: 201, body: before };
  }
  const now = new Date().toISOString();
  const made = { id, ...written(values), archivedAt: null, createdAt: now, updatedAt: now };
  banks.set(token, [made, ...bank]);
  return { status: 201, body: made };
}

const replace = (token: string, next: Question): Answer => {
  banks.set(
    token,
    bankOf(token).map((one) => (one.id === next.id ? next : one)),
  );
  return { status: 200, body: next };
};

function save(token: string, question: Question, raw: unknown): Answer {
  const body = SaveQuestionBody.safeParse(raw);
  if (!body.success) {
    return failure('validation_failed');
  }
  const { seenUpdatedAt, ...values } = body.data;
  return seenUpdatedAt === question.updatedAt
    ? replace(token, { ...question, ...written(values), updatedAt: new Date().toISOString() })
    : failure('conflict');
}

async function answerOne(req: IncomingMessage, token: string, url: URL): Promise<Answer> {
  const [, id, step] = ONE.exec(url.pathname) ?? [];
  const question = bankOf(token).find((one) => one.id === id);
  if (!question) {
    return failure('not_found');
  }
  if (step !== undefined) {
    const now = new Date().toISOString();
    const archivedAt = step === 'archive' ? now : null;
    return replace(token, { ...question, archivedAt, updatedAt: now });
  }
  return req.method === 'PUT'
    ? save(token, question, await readJson(req))
    : { status: 200, body: question };
}

async function answer(req: IncomingMessage, url: URL): Promise<Answer> {
  const caller = whoCalls(req);
  if ('status' in caller) {
    return personaFailure(caller);
  }
  const { token } = caller;
  if (!permissionsNow(token).includes('courses.manage')) {
    return failure('forbidden');
  }
  if (url.pathname !== PATH) {
    return answerOne(req, token, url);
  }
  return req.method === 'POST' ? add(token, await readJson(req)) : pageOf(bankOf(token), url);
}

export const isQuestionsPath = (pathname: string): boolean =>
  pathname === PATH || ONE.test(pathname);

export async function answerQuestions(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<void> {
  send(res, await answer(req, url));
}
