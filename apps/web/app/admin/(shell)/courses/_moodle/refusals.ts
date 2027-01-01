export const NOT_MOODLE =
  'It is not the backup of a Moodle course, or it is damaged. In Moodle, open the course, choose Backup, and download the .mbz file.';
const TOO_MANY_FILES =
  'It lists more files than one course may have. Make the backup again without enrolled users, then choose that file.';

/** What the API names when something in a backup is wrong: the file it is in. */
const PLACES: ReadonlyMap<string, string> = new Map([
  ['file', NOT_MOODLE],
  ['moodle_backup.xml', NOT_MOODLE],
  ['files.xml', TOO_MANY_FILES],
]);
/** A name in a backup can be very long. It helps nobody then. */
const MAX_PLACE = 255;

function refused([place = 'file']: readonly string[]): string {
  const known = PLACES.get(place);
  if (known) {
    return known;
  }
  const text = 'Something in it is not as Moodle makes it. Make the backup again.';
  return place.length > MAX_PLACE ? text : `${text} What is wrong is in ${place}.`;
}

export const MOODLE_REFUSALS = {
  refused,
  tooBig:
    'It is over 512 MB once unpacked, which is more than this LMS takes. Make the backup again without enrolled users, or without the largest videos.',
} as const;
