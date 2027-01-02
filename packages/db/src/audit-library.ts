import {
  LESSON_FILE_DETAILS,
  LESSON_FILE_TARGETS,
  type LessonFileAudit,
} from './audit-lesson-files.js';
import { oneOf } from './audit-roles.js';

/** What an author can change on a library item. Only these names are recorded, never the values. */
const LIBRARY_FIELDS = ['title', 'description', 'content', 'thumbnail'] as const;
export type LibraryField = (typeof LIBRARY_FIELDS)[number];

/** The library and the question bank, and the uploaded files that lessons and library items name. */
export interface LibraryAudit extends LessonFileAudit {
  'library_item.created': Record<string, never>;
  'library_item.updated': { changed: LibraryField[] };
  'library_item.archived': Record<string, never>;
  'library_item.restored': Record<string, never>;
  'question.created': Record<string, never>;
  'question.updated': Record<string, never>;
  'question.archived': Record<string, never>;
  'question.restored': Record<string, never>;
}

const none = (): Record<string, never> => ({});

export const LIBRARY_DETAILS = {
  'library_item.created': none,
  'library_item.updated': ({ changed }: LibraryAudit['library_item.updated']) => ({
    changed: changed.map((field) => oneOf(LIBRARY_FIELDS, field, 'a changed field')),
  }),
  'library_item.archived': none,
  'library_item.restored': none,
  'question.created': none,
  'question.updated': none,
  'question.archived': none,
  'question.restored': none,
  ...LESSON_FILE_DETAILS,
};

export const LIBRARY_TARGETS = {
  'library_item.created': 'library_item',
  'library_item.updated': 'library_item',
  'library_item.archived': 'library_item',
  'library_item.restored': 'library_item',
  'question.created': 'question',
  'question.updated': 'question',
  'question.archived': 'question',
  'question.restored': 'question',
  ...LESSON_FILE_TARGETS,
} as const satisfies Record<keyof LibraryAudit, string>;
