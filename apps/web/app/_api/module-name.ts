/** What is stored for a module without a name, as every module needs one. Never shown to anyone. */
export const NO_NAME = 'Untitled';

/** The name a module was given, or nothing. */
export const ownName = (stored: string | null): string =>
  stored === null || ['', NO_NAME].includes(stored.trim()) ? '' : stored;

/** Its place in the course, from 1, in words. */
export const placeName = (place: number): string => `Module ${place}`;

/** What a module is called: its own name, or its place while it has none. */
export const moduleName = (stored: string | null, place: number): string =>
  ownName(stored).trim() || placeName(place);
