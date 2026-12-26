import { REMINDER_LIMITS, type ReminderSettings } from '@open-lms/contracts';

export type DaysKey = 'daysBefore' | 'daysAfter';

const OFFERED: Readonly<Record<DaysKey, readonly number[]>> = {
  daysBefore: [14, 7, 1],
  daysAfter: [1, 7, 14],
};

export interface DayChoice {
  day: number;
  isChosen: boolean;
  /** One more than there may be, or the only one that is left. */
  isFixed: boolean;
}

/** The days to choose from, in the order in which they come. Those set through the API too. */
export function choicesOf(settings: ReminderSettings, key: DaysKey): DayChoice[] {
  const chosen = settings[key];
  const isLast = settings.daysBefore.length + settings.daysAfter.length === 1;
  const isFull = chosen.length >= REMINDER_LIMITS.reminders;
  const days = [...new Set([...OFFERED[key], ...chosen])].sort((one, other) =>
    key === 'daysAfter' ? one - other : other - one,
  );
  return days.map((day) => {
    const isChosen = chosen.includes(day);
    return { day, isChosen, isFixed: isChosen ? isLast : isFull };
  });
}

export function withDay(
  settings: ReminderSettings,
  key: DaysKey,
  { day, isChosen }: DayChoice,
): ReminderSettings {
  const others = settings[key].filter((other) => other !== day);
  return { ...settings, [key]: isChosen ? others : [...others, day] };
}
