import { ItemParams } from '@open-lms/contracts';

/**
 * The address of a lesson in the preview, on the API. Null when the ids are none. It stands alone,
 * as the route that passes on a video cannot load what only a page's server code may.
 */
export function previewItemAt(given: Readonly<Record<string, string>>): string | null {
  const at = ItemParams.safeParse(given);
  return at.success ? `/courses/${at.data.courseId}/preview/items/${at.data.itemId}` : null;
}

const FileId = ItemParams.shape.itemId.optional();

/** The address of its video. With `file` it is that one alone, and no other that took its place. */
export function previewVideoAt(given: {
  courseId: string;
  itemId: string;
  file?: string;
}): string | null {
  const { file, ...lesson } = given;
  const at = previewItemAt(lesson);
  const id = FileId.safeParse(file);
  if (at === null || !id.success) {
    return null;
  }
  return id.data === undefined ? `${at}/video` : `${at}/video?file=${id.data}`;
}
