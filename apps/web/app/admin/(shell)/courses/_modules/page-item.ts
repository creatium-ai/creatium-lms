import type { Written } from '../_write/useWriting';
import type { DraftItem } from './draft';

/** Once someone has opened a package it stays, whatever the page says. */
function contentOf(was: DraftItem | undefined, written: Written): DraftItem['content'] {
  const isKept = was?.started === true && was.content.kind === 'scorm';
  const kind = written.hasPackage || isKept ? 'scorm' : 'page';
  return { kind, pageId: written.pageId };
}

/** A lesson that is written here, as it is in the draft. */
export const pageItem = (key: string, was: DraftItem | undefined, written: Written): DraftItem => ({
  key,
  id: was?.id ?? null,
  title: written.title,
  optional: was?.optional,
  hidden: was?.hidden,
  opens: was?.opens,
  description: was?.description ?? null,
  content: contentOf(was, written),
  started: was?.started ?? false,
  package: was?.package,
});
