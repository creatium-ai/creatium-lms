import { type PollReportRow } from '@open-lms/db';
import { toCsv } from '../http/csv.js';

const WHOLE = 100;
const TOO_FEW = 'Results show once enough people have answered.';

const shareOf = (count: number, answered: number): string =>
  `${answered === 0 ? 0 : Math.round((count / answered) * WHOLE)}%`;

/**
 * With names, a line for each person. Without, a line for each answer and nothing about people, and
 * only that there is nothing to tell while too few answered.
 */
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
  if (results.answered === 0) {
    return toCsv([TOO_FEW], []);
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
