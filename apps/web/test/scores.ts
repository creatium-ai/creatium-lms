import type { ReportedScore } from '@open-lms/contracts';

const lesson = (last: number, title: string) => ({
  id: `77777777-7777-4777-8777-${String(last).padStart(12, '0')}`,
  title,
});

export const aScore = (over: Partial<ReportedScore> = {}): ReportedScore => ({
  item: null,
  scaled: null,
  raw: null,
  verdict: null,
  final: true,
  ...over,
});

/** A course of modules: a pass, a fail below zero, and extra credit that may still change. */
export const SCORED_LESSONS: readonly ReportedScore[] = [
  aScore({ item: lesson(1, 'Safety quiz'), scaled: 0.85, verdict: 'passed' }),
  aScore({ item: lesson(2, 'Ladder check'), scaled: -0.25, verdict: 'failed' }),
  aScore({ item: lesson(3, 'Final essay'), scaled: 1.05, final: false }),
];
