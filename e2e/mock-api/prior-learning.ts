// Certificates from elsewhere: a learner adds them, and who reviews the person accepts or declines.
// As in the real API, a review of an older one is refused, and nothing here changes a level.
import { randomUUID } from 'node:crypto';
import {
  type AddedPriorLearning,
  type KeptPriorFile,
  NewPriorLearning,
  PriorLearningReview,
  type MyPriorLearning,
  type PersonPriorLearning,
  type PriorLearning,
} from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import { CROWD } from './courses-data.ts';
import { NOT_FOUND, NOT_VALID, ok, refuse, type Answer as LearnerAnswer } from './learning.ts';
import { seedPeople } from './people-data.ts';
import type { Session } from './sessions.ts';

const DAY = '2026-12-15T09:00:00.000Z';
const PDF: PriorLearning['file'] = { type: 'application/pdf', bytes: 20_480 };

const added = (input: NewPriorLearning): PriorLearning => ({
  ...input,
  id: randomUUID(),
  file: null,
  state: 'waiting',
  reason: null,
  reviewedBy: null,
  reviewedAt: null,
  addedAt: DAY,
  revision: 1,
});

const mine = new WeakMap<Session, PriorLearning[]>();
const itemsOf = (session: Session): PriorLearning[] => mine.get(session) ?? [];
const list = (session: Session): LearnerAnswer => ok<MyPriorLearning>({ items: itemsOf(session) });

export const listMine = list;

export function addMine(session: Session, input: unknown): LearnerAnswer {
  const body = NewPriorLearning.safeParse(input);
  if (!body.success) {
    return NOT_VALID;
  }
  const one = added(body.data);
  mine.set(session, [one, ...itemsOf(session)]);
  return ok<AddedPriorLearning>({ items: itemsOf(session), added: one.id });
}

export function removeMine(session: Session, id: string): LearnerAnswer {
  const found = itemsOf(session).find((item) => item.id === id);
  if (!found || found.state === 'accepted') {
    return found ? refuse(409, 'conflict') : NOT_FOUND;
  }
  mine.set(
    session,
    itemsOf(session).filter((item) => item !== found),
  );
  return list(session);
}

export function keepMyFile(session: Session, id: string): LearnerAnswer {
  const found = itemsOf(session).find((item) => item.id === id);
  if (!found) {
    return NOT_FOUND;
  }
  Object.assign(found, { file: PDF, revision: found.revision + 1 });
  return ok<KeptPriorFile>({ type: 'application/pdf' });
}

/** The one person of the people page who brought a certificate. */
export const certifiedPerson = (): string | undefined => seedPeople().slice(-CROWD)[3]?.id;

const brought = new Map<string, PriorLearning[]>();
function itemsFor(token: string, personId: string): PriorLearning[] {
  if (personId !== certifiedPerson()) {
    return [];
  }
  const known = brought.get(token);
  const items = known ?? [
    {
      ...added({
        title: 'First aid at work',
        issuer: 'Harbor Training School',
        issuedOn: '2026-03-01',
        expiresOn: '2029-03-01',
        link: 'https://example.org/certificates/1',
      }),
      file: PDF,
    },
  ];
  brought.set(token, items);
  return items;
}

export function listTheirs(token: string, personId: string): Answer {
  const body: PersonPriorLearning = { items: itemsFor(token, personId), canReview: true };
  return { status: 200, body };
}

export function reviewTheirs(
  token: string,
  [personId, id]: readonly [string, string],
  input: unknown,
): Answer {
  const review = PriorLearningReview.safeParse(input);
  const found = itemsFor(token, personId).find((item) => item.id === id);
  if (!review.success || !found) {
    return failure(review.success ? 'not_found' : 'validation_failed');
  }
  const { decision, reason = null, revision } = review.data;
  if (revision !== found.revision) {
    return failure('conflict', [{ path: 'body.revision', message: 'changed' }]);
  }
  Object.assign(found, {
    state: decision === 'accept' ? 'accepted' : 'declined',
    ...{ reason, reviewedBy: 'Priya Nair', reviewedAt: DAY, revision: revision + 1 },
  });
  return { status: 200, body: { items: itemsFor(token, personId) } satisfies MyPriorLearning };
}
