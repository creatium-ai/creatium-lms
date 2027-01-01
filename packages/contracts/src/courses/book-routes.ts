import { z } from 'zod';
import type { Chapter } from './book.js';
import { PageText } from './page-lines.js';

export const MAX_CHOICES = 6;
export const MAX_CHOICE_LENGTH = 200;

/** Where a reader can go from a chapter. `to` is a chapter of the same book. */
export const ChapterChoice = z.strictObject({
  label: PageText.max(MAX_CHOICE_LENGTH).regex(/\S/),
  to: z.string(),
});
export type ChapterChoice = z.infer<typeof ChapterChoice>;
export const ChapterChoices = z.array(ChapterChoice).min(1).max(MAX_CHOICES);

interface Stop {
  id: string;
  choices?: readonly ChapterChoice[] | undefined;
}

/** A choice leads to another chapter of the book, and never out of it. */
export function validRoutes(chapters: readonly Stop[]): boolean {
  const ids = new Set(chapters.map(({ id }) => id));
  return chapters.every(({ id, choices = [] }) =>
    choices.every(({ to }) => to !== id && ids.has(to)),
  );
}

/** With a choice anywhere, a book is read by its choices and not from front to back. */
export const hasRoutes = (chapters: readonly Stop[]): boolean =>
  chapters.some(({ choices }) => choices?.length);

/** A route ends at a chapter without choices. */
export const isEnding = ({ choices }: Pick<Stop, 'choices'>): boolean => !choices?.length;

/** What can be read from a chapter on, with that chapter. */
export function reachedFrom<T extends Stop>(chapters: readonly T[], start: string): T[] {
  const seen = new Set([start]);
  // A set also gives what is added to it while it is read.
  for (const id of seen) {
    const choices = chapters.find((chapter) => chapter.id === id)?.choices ?? [];
    choices.forEach(({ to }) => seen.add(to));
  }
  return chapters.filter(({ id }) => seen.has(id));
}

export const canEnd = (chapters: readonly Stop[], start: string): boolean =>
  reachedFrom(chapters, start).some(isEnding);

/** The chapters without these, and without the choices that led to them. */
export const withoutChapters = (chapters: readonly Chapter[], lost: readonly Chapter[]) =>
  chapters
    .filter((chapter) => !lost.includes(chapter))
    .map(({ choices, ...chapter }): Chapter => {
      const left = choices?.filter(({ to }) => !lost.some(({ id }) => id === to));
      return left?.length ? { ...chapter, choices: left } : chapter;
    });
