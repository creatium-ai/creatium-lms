import type { MyCourse } from '@open-lms/contracts';

/**
 * When a course was completed, for `LocalDate`. The day somebody marked it for comes first: the
 * time kept for a mark can be on the day before, where the reader is.
 */
export const completedOn = ({
  completedAt,
  completedDay,
}: Pick<MyCourse, 'completedAt' | 'completedDay'>): string | null => completedDay ?? completedAt;
