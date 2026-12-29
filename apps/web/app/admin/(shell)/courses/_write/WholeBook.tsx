'use client';

import { bookDoc } from '@open-lms/contracts';
import type { JSX } from 'react';
import { PageBody } from '../../../../_page/PageBody';
import { usePrinting } from '../../../../_page/use-printing';
import { pictureAt } from './pages-client';
import type { EditingBook } from './useBook';

/** Every chapter, only while printing: the editor holds just the one that is open. */
export function WholeBook({ book }: { book: EditingBook }): JSX.Element | null {
  const isPrinting = usePrinting();
  if (!isPrinting || !book.current) {
    return null;
  }
  return (
    <div data-print-book="">
      <PageBody doc={bookDoc(book.entries)} pictureAt={pictureAt} pictureLoading="eager" />
    </div>
  );
}
