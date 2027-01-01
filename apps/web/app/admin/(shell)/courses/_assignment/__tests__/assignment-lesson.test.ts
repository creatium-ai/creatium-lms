import { describe, expect, it } from 'vitest';
import { ASSIGNMENT_ERRORS as E } from '../assignment-copy';
import { OPENING_COPY, openingValues } from '../../_modules/opening';
import { assignmentValuesOf, checkAssignment, emptyAssignment } from '../assignment-lesson';
import { noPeers, type PeerValues } from '../peer-lesson';

const VALUES = {
  ...emptyAssignment(),
  title: ' Plan a talk ',
  instructions: ' Plan a talk of ten minutes. ',
  accepts: ['link' as const],
  files: false,
  optional: false,
  peers: noPeers(),
};
const made = () => {
  const checked = checkAssignment({ values: VALUES, was: null, key: 'k1' });
  if (!checked.ok) {
    throw new Error('it should be right');
  }
  return checked.item;
};

describe('an assignment as an author types it', () => {
  it('is a new lesson, without the spaces around the words', () => {
    expect(made()).toMatchObject({
      key: 'k1',
      id: null,
      title: 'Plan a talk',
      content: {
        kind: 'assignment',
        instructions: 'Plan a talk of ten minutes.',
        accepts: ['link'],
      },
    });
  });

  it('says everything that is missing at once', () => {
    const values = { ...emptyAssignment(), accepts: [] };
    expect(checkAssignment({ values, was: null, key: 'k1' })).toEqual({
      ok: false,
      errors: { title: E.title, instructions: E.instructions, accepts: E.accepts },
    });
  });

  it('keeps which lesson it is when it changes', () => {
    const was = { ...made(), id: '6f6f6f6f-0000-4000-8000-000000000001', started: true };
    expect(assignmentValuesOf(was)).toMatchObject({
      title: 'Plan a talk',
      instructions: 'Plan a talk of ten minutes.',
      accepts: ['link'],
      files: false,
      optional: false,
      opens: VALUES.opens,
      peers: { byLearners: false },
    });
    const values = { ...assignmentValuesOf(was), instructions: 'Plan a longer one.' };
    expect(checkAssignment({ values, was, key: was.key })).toMatchObject({
      ok: true,
      item: { id: was.id, started: true, content: { instructions: 'Plan a longer one.' } },
    });
  });

  it('can open some days after the start, and says what is wrong with that', () => {
    const after = (days: string) => ({
      ...VALUES,
      opens: { ...openingValues(null), way: 'after' as const, days },
    });
    const checked = checkAssignment({ values: after('7'), was: null, key: 'k1' });
    expect(checked).toMatchObject({ ok: true, item: { opens: { afterDays: 7 } } });
    expect(checkAssignment({ values: after('soon'), was: null, key: 'k1' })).toEqual({
      ok: false,
      errors: { opens: OPENING_COPY.daysWrong },
    });
  });

  it('says that files can come, and that they no longer can', () => {
    expect(made().content).not.toHaveProperty('files');
    const on = checkAssignment({ values: { ...VALUES, files: true }, was: null, key: 'k1' });
    if (!on.ok) {
      throw new Error('it should be right');
    }
    expect(on.item.content).toMatchObject({ files: true });
    expect(assignmentValuesOf(on.item).files).toBe(true);
    expect(checkAssignment({ values: VALUES, was: on.item, key: 'k1' })).toMatchObject({
      item: { content: { files: false } },
    });
  });

  it('can be optional, and required again', () => {
    const first = checkAssignment({ values: { ...VALUES, optional: true }, was: null, key: 'k1' });
    expect(first).toMatchObject({ ok: true, item: { optional: true } });
    const was = { ...made(), optional: true };
    expect(assignmentValuesOf(was).optional).toBe(true);
    const values = { ...assignmentValuesOf(was), optional: false };
    expect(checkAssignment({ values, was, key: 'k1' })).toMatchObject({
      ok: true,
      item: { optional: false },
    });
  });
});

describe('an assignment that other learners review', () => {
  const asking = (...texts: string[]): PeerValues => ({
    byLearners: true,
    reviews: 3,
    questions: texts.map((text, at) => ({ id: `q${at}`, text, answer: at ? 'points' : 'words' })),
  });
  const check = (peers: PeerValues) =>
    checkAssignment({ values: { ...VALUES, peers }, was: null, key: 'k1' });

  it('is sent with its questions, and read back the same', () => {
    const checked = check(asking(' What is good? ', 'How clear is it?'));
    const peerReview = {
      reviews: 3,
      questions: [
        { text: 'What is good?', answer: 'words' },
        { text: 'How clear is it?', answer: 'points' },
      ],
    };
    expect(checked).toMatchObject({ ok: true, item: { content: { peerReview } } });
    expect(checked.ok && assignmentValuesOf(checked.item).peers).toMatchObject({
      byLearners: true,
      ...peerReview,
    });
  });

  it('says which question is empty or there twice', () => {
    expect(check(asking('Good?', ' '))).toEqual({
      ok: false,
      errors: { peers: { q1: E.question } },
    });
    expect(check(asking('Good?', 'good?'))).toEqual({
      ok: false,
      errors: { peers: { q1: E.twice } },
    });
  });

  it('takes no files, also where it took them before', () => {
    const peers = asking('What is good?', 'How clear is it?');
    const typed = { ...VALUES, files: true };
    const was = checkAssignment({ values: typed, was: null, key: 'k1' });
    const values = { ...typed, peers };
    const before = was.ok ? was.item : null;
    expect(checkAssignment({ values, was: before, key: 'k1' })).toMatchObject({
      ok: true,
      item: { content: { files: false, peerReview: { reviews: 3 } } },
    });
  });

  it('sends nothing of it once a trainer is chosen', () => {
    const checked = check({ ...asking('', ''), byLearners: false });
    expect(checked.ok && checked.item.content).not.toHaveProperty('peerReview');
  });
});
