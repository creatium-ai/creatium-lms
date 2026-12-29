import { type Selection } from '../assessment-skills.js';
import { type CourseContentValues } from '../courses/authoring.js';
import { type LinkShown } from '../courses/content-values.js';
import { type libraryItems } from '../schema.js';

export type LibraryItemRow = typeof libraryItems.$inferSelect;
export type LibraryKindName = LibraryItemRow['kind'];

export interface LibraryItemRecord extends LibraryItemRow, Selection {
  /** How many courses have it now. One that has it twice counts once. */
  usedInCourses: number;
}

export interface LibraryContentValues extends CourseContentValues, LinkShown, Selection {
  kind: LibraryKindName;
  /** Null for a page, which has `pageId` in its place. */
  contentUrl: string | null;
  pageId?: string | null;
}

export interface NewLibraryItem {
  title: string;
  description: string | null;
  content: LibraryContentValues;
  thumbnailUrl: string | null;
}

/** Only the fields given change. Null takes a description or a picture away. */
export type LibraryItemChanges = Partial<NewLibraryItem>;
