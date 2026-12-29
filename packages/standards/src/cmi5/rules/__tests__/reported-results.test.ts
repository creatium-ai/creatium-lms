import { expect, it } from 'vitest';
import { CMI5_EXTENSIONS } from '../../vocabulary.js';
import { summariseCmi5Au } from '../summary.js';
import { accept, auStatement, IDS, initialized, RESULTS, SECOND, T0 } from './harness.js';

it('leaves the points blank when a retake passes without giving a score', () => {
  const first = initialized(IDS.quiz);
  const failed = accept(first.registration, [
    auStatement(first, 'failed', {
      result: { ...RESULTS.failed, score: { raw: 3, min: 0, max: 10 } },
    }),
  ]);
  const next = initialized(IDS.quiz, failed);
  const passed = accept(next.registration, [
    auStatement(next, 'passed', { result: RESULTS.passed }),
  ]);
  expect(summariseCmi5Au(passed, IDS.quiz)).toMatchObject({
    success: 'passed',
    scoreRaw: null,
    scoreScaled: null,
  });
});

it('keeps an explicit zero even when the point range would give a higher fraction', () => {
  const quiz = initialized();
  const score = { raw: 2, min: 0, max: 10, scaled: 0 };
  const failed = auStatement(quiz, 'failed', {
    masteryScore: 0.5,
    result: { ...RESULTS.failed, score },
  });
  const after = accept(quiz.registration, [failed]);
  expect(summariseCmi5Au(after, IDS.quiz)).toMatchObject({ scoreRaw: 2, scoreScaled: 0 });
});

it('keeps the last valid progress when a page reports more than 100 percent', () => {
  const quiz = initialized();
  const page = (percent: number) =>
    auStatement(quiz, 'https://example.org/verbs/read', {
      cmi5Category: false,
      result: { extensions: { [CMI5_EXTENSIONS.progress]: percent } },
    });
  const after = accept(quiz.registration, [page(65), page(101)]);
  expect(summariseCmi5Au(after, IDS.quiz)).toMatchObject({ progress: 0.65, completed: false });
});

it('does not award a quiz pass for a practice question that uses the same verb', () => {
  const quiz = initialized();
  const practice = auStatement(quiz, 'passed', {
    cmi5Category: false,
    moveOnCategory: false,
    result: { ...RESULTS.passed, score: { scaled: 1 } },
  });
  const question = { id: 'https://example.org/questions/3' };
  const after = accept(quiz.registration, [{ ...practice, object: question }]);
  expect(summariseCmi5Au(after, IDS.quiz)).toMatchObject({ success: 'unknown', scoreScaled: null });
});

it('keeps the passing score when a later session reports a failure dated before the pass', () => {
  const quiz = initialized();
  const passed = auStatement(quiz, 'passed', {
    at: T0 + 4 * SECOND,
    masteryScore: 0.5,
    result: { ...RESULTS.passed, score: { scaled: 0.9 } },
  });
  const next = initialized(IDS.quiz, accept(quiz.registration, [passed]));
  const earlier = auStatement(next, 'failed', {
    at: T0 + 2 * SECOND,
    masteryScore: 0.5,
    result: { ...RESULTS.failed, score: { scaled: 0.1 } },
  });
  const after = accept(next.registration, [earlier]);
  expect(summariseCmi5Au(after, IDS.quiz)).toMatchObject({ success: 'passed', scoreScaled: 0.9 });
});
