'use client';

import { Button, Menu } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import type { JSX } from 'react';
import type { FileKind } from '../_own/copy';
import { newFilePath } from '../_own/paths';
import { TOOL_COURSE_PATH } from '../_tool/paths';
import { ADD_COPY as A, LIBRARY_COPY as C } from './copy';

/** What to add: an item any course can use, or something that is assigned on its own for now. */
export function AddMenu({ onItem }: { onItem: () => void }): JSX.Element {
  const router = useRouter();
  const alone = (id: 'tool' | FileKind, href: string) => ({
    id,
    label: A[id],
    hint: A.alone,
    onSelect: () => router.push(href),
  });
  return (
    <Menu
      label={C.add}
      items={[
        { id: 'item', label: A.item, onSelect: onItem },
        alone('tool', TOOL_COURSE_PATH),
        alone('package', newFilePath('package')),
        alone('video', newFilePath('video')),
      ]}
      renderTrigger={(props) => <Button {...props}>{C.add}</Button>}
    />
  );
}
