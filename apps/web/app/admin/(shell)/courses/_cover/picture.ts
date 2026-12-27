import { DEFAULT_PICTURES, type Photo } from './defaults';

/** What a course's picture is chosen from. */
export interface Pictured {
  title: string;
  /** An address on another site. */
  thumbnailUrl: string | null;
  /** Only a course that is saved can have an uploaded picture, which is asked for by its id. */
  id?: string;
  coverPhoto?: string | null;
  coverVersion?: string | null;
}

const FNV_START = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

// FNV-1a, because names in a library differ by a word or a number ("…, part 2") and a plain sum
// of letters would give such neighbours the same picture.
function numberOf(text: string): number {
  let hash = FNV_START;
  for (const letter of text) {
    hash = Math.imul(hash ^ (letter.codePointAt(0) ?? 0), FNV_PRIME);
  }
  return hash >>> 0;
}

const placeOf = (title: string): number =>
  numberOf(title.trim().toLowerCase()) % DEFAULT_PICTURES.length;

export const defaultPhotoOf = (title: string): Photo | undefined =>
  DEFAULT_PICTURES[placeOf(title)];

export const photoNamed = (name: string | null | undefined): Photo | undefined =>
  DEFAULT_PICTURES.find((photo) => photo.name === name);

/**
 * With the upload tile they fill two rows of three. The person's own picture, or one more tile,
 * takes the place of one.
 */
export const PHOTOS = 5;

/** For an `<img>`: the picture, and what of it stays in view when it is one of ours. */
export function framed(src: string): {
  src: string;
  'data-shared-cover'?: boolean;
  style?: { objectPosition: string };
} {
  const photo = DEFAULT_PICTURES.find((candidate) => candidate.src === src);
  if (!photo) {
    return { src };
  }
  return {
    src,
    'data-shared-cover': true,
    ...(photo.at && { style: { objectPosition: photo.at } }),
  };
}

/** The photos to choose from: the one that goes with the name first, and always the chosen one. */
export function choicesOf(title: string, chosen: string, count = PHOTOS): Photo[] {
  const start = placeOf(title);
  const turned = [...DEFAULT_PICTURES.slice(start), ...DEFAULT_PICTURES.slice(0, start)];
  const row = turned.slice(0, count);
  const picked = photoNamed(chosen);
  return picked && !row.includes(picked) ? [...row.slice(0, -1), picked] : row;
}

/**
 * The picture of a course that has none of its own. It is picked from the name alone, so the
 * course shows the same one before it is saved, in the list and on its own page.
 */
export const defaultPictureOf = (title: string): string => defaultPhotoOf(title)?.src ?? '';

/** A picture that is loaded from somewhere: the one uploaded for the course, or its address. */
export const loadedPictureOf = ({ id, coverVersion, thumbnailUrl }: Pictured): string | null =>
  id && coverVersion
    ? `/admin-api/courses/${encodeURIComponent(id)}/picture?v=${encodeURIComponent(coverVersion)}`
    : thumbnailUrl;

/** The picture of a course: its own when it has one, else one of the default pictures. */
export const pictureOf = (course: Pictured): string =>
  loadedPictureOf(course) ?? photoNamed(course.coverPhoto)?.src ?? defaultPictureOf(course.title);

/** What is typed, with the photo that goes with this name when none was chosen. */
export const withPhoto = <Values extends { coverPhoto: string }>(
  values: Values,
  title: string,
): Values => ({
  ...values,
  coverPhoto: values.coverPhoto || (defaultPhotoOf(title)?.name ?? ''),
});
