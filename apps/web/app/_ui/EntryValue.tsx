import { ContentUrl, type ShownAnswer } from '@open-lms/contracts';
import type { JSX } from 'react';
import { z } from 'zod';
import { DueDate } from '../(learner)/_courses/LocalDate';

const isDay = (value: string): boolean => z.iso.date().safeParse(value).success;

/**
 * What somebody filled in. Its author may have made the field another kind since, so a link and a
 * date are only shown as one where they still are one. A link is its plain address, with no preview.
 */
export function EntryValue({ answer: { type, value } }: { answer: ShownAnswer }): JSX.Element {
  if (type === 'link' && ContentUrl.safeParse(value).success) {
    return (
      <a href={value} target="_blank" rel="noopener noreferrer nofollow">
        {value}
      </a>
    );
  }
  return type === 'date' && isDay(value) ? <DueDate iso={value} /> : <>{value}</>;
}
