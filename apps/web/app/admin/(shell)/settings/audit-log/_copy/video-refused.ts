/** Why an uploaded video was turned down, by the code it is recorded with. */
export const VIDEO_REFUSED: Readonly<Record<string, string>> = {
  not_a_video: 'it is not an MP4 or WebM video',
  codec: 'browsers cannot play it',
  duration: 'its length cannot be read',
  too_long: 'it is longer than a day',
  unreadable: 'the file is damaged',
  no_place: 'its module, lesson or course was removed',
  item_changed: 'its lesson was changed after the upload started',
};
