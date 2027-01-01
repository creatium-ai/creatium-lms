/** The parts of an event in the calendar that can be changed. */
export const EVENT_FIELDS: Readonly<Record<string, string>> = {
  title: 'title',
  time: 'time',
  where: 'place or link',
  note: 'note',
  audience: 'who it is for',
};
