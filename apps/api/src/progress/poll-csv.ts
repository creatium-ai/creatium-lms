import { type PollReportRow } from '@open-lms/db';
import { toCsv } from '../http/csv.js';

const WHOLE = 100;

const shareOf = (count: number, answered: number): string =>
  `${answered === 0 ? 0 : Math.round((count / answered) * WHOLE)}%`;

/** With names, a line for each person. Without, a line for each answer and nothing about people. */
export function pollCsv({ poll, results, people }: PollReportRow): string {
  if (people) {
    const picked = (ids: readonly string[]) =>
      poll.options.filter(({ id }) => ids.includes(id)).map(({ text }) => text);
    return toCsv(
      ['Name', 'Answer'],
      people.map(({ displayName, email, optionIds }) => [
        displayName ?? email,
        picked(optionIds).join('; '),
      ]),
    );
  }
  const counts = new Map(results.counts.map(({ optionId, count }) => [optionId, count]));
  return toCsv(
    ['Answer', 'People', 'Share of people'],
    poll.options.map(({ id, text }) => {
      const count = counts.get(id) ?? 0;
      return [text, String(count), shareOf(count, results.answered)];
    }),
  );
}
