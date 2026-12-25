import { hasPackage, type PageDoc } from '@open-lms/contracts';
import type { ReactNode } from 'react';

export interface PackageAsk {
  /** It is stored with the lesson, so the page can say where it plays. */
  onAdded: () => void;
  /** What was changed before could not be saved, so there is no place for it. */
  onRefused: () => void;
  onClose: () => void;
}

/** What the holder of a page knows about the package in it. A page of the library has none. */
export interface Packing {
  /** The lesson has a package now. */
  has: boolean;
  /** Asks for the file, over the page. Left out where none can be added. */
  ask?: (asked: PackageAsk) => ReactNode;
}

/** The page as it is opened: with a place for the package just where there is one. */
export function placed(doc: PageDoc, isPacked: boolean): PageDoc {
  if (hasPackage(doc) === isPacked) {
    return doc;
  }
  const others = doc.content.filter(({ type }) => type !== 'package');
  return { ...doc, content: isPacked ? [...others, { type: 'package' }] : others };
}
