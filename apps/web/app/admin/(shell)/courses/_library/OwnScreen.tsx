'use client';

import { useRouter } from 'next/navigation';
import { useState, type JSX } from 'react';
import { refreshAfterChange } from '../../../../_update/old-page';
import { ActionLink } from '../../../_ui/parts';
import type { SectionMessage } from '../_course/section-parts';
import { CoursesScreen, type CoursesScreenProps } from '../_list/CoursesScreen';
import { AddButton, Adding } from './Adding';
import { addedText, LIBRARY_COPY as C } from './copy';
import { LIBRARY_PATH } from './library-state';
import { Said } from './Said';
import { useAdding } from './useAdding';

/** The view of the library with what is assigned on its own. It adds as the library does. */
export function OwnScreen(props: Omit<CoursesScreenProps, 'area'>): JSX.Element {
  const router = useRouter();
  const [said, setSaid] = useState<SectionMessage | null>(null);
  const adding = useAdding({
    onStart: () => setSaid(null),
    onAdded: (title) => setSaid({ ok: true, text: addedText(title) }),
    onChanged: () => refreshAfterChange(router),
  });
  // An item is no part of this view, so the way to it stands beside the words.
  const toLibrary = <ActionLink href={LIBRARY_PATH}>{C.toLibrary}</ActionLink>;
  return (
    <>
      <CoursesScreen
        {...props}
        area="own"
        actions={<AddButton adding={adding} />}
        said={said && <Said said={said} action={toLibrary} />}
      />
      <Adding adding={adding} />
    </>
  );
}
