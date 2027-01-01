import type { PollResults } from '@open-lms/contracts';

const WHOLE = 100;

export const countOf = ({ counts }: PollResults, optionId: string): number =>
  counts.find((one) => one.optionId === optionId)?.count ?? 0;

/** The part of the people who answered that picked this. With several picks these add up to more. */
export const shareOf = (results: PollResults, optionId: string): number =>
  results.answered === 0 ? 0 : countOf(results, optionId) / results.answered;

export const percentOf = (results: PollResults, optionId: string): string =>
  `${Math.round(shareOf(results, optionId) * WHOLE)}%`;
