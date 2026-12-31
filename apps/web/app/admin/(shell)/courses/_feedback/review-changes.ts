import type { CourseSurvey, SurveyQuestion } from '@open-lms/contracts';
import { CHANGE_COPY as C } from './copy';
import { bodyOf, dropsWaiting, type Draft } from './draft';
import { forReplacement, sameOptions } from './review-draft';

type Wanted = ReturnType<typeof bodyOf>['questions'][number];

function changedIn(wanted: Wanted, saved: SurveyQuestion): string[] {
  const isAnsweredAlike = wanted.kind === saved.kind && sameOptions(wanted.options, saved.options);
  return [
    ...(wanted.text === saved.text ? [] : [C.reworded(saved.text, wanted.text)]),
    ...(isAnsweredAlike ? [] : [C.answer(wanted.text)]),
  ];
}

function questionChanges(wanted: readonly Wanted[], saved: readonly SurveyQuestion[]): string[] {
  const kept = wanted.flatMap(({ id }) => (id === undefined ? [] : [id]));
  const left = saved.filter(({ id }) => kept.includes(id));
  return [
    ...wanted.flatMap((question) => {
      const before = saved.find(({ id }) => id === question.id);
      return before ? changedIn(question, before) : [C.added(question.text)];
    }),
    ...saved.filter(({ id }) => !kept.includes(id)).map(({ text }) => C.removed(text)),
    ...(left.every(({ id }, index) => id === kept[index]) ? [] : [C.order]),
  ];
}

/** What replacing the saved settings with this draft changes, one line for each. */
export function changesOf(draft: Draft, current: CourseSurvey): string[] {
  const replacing = forReplacement(draft, current);
  const { enabled, withNames, questions } = bodyOf(replacing);
  return [
    ...(enabled === current.enabled ? [] : [enabled ? C.on : C.off]),
    ...(withNames === current.withNames ? [] : [withNames ? C.named : C.unnamed]),
    ...questionChanges(questions, current.questions),
    ...(dropsWaiting(replacing, current) ? [C.dropped] : []),
  ];
}
