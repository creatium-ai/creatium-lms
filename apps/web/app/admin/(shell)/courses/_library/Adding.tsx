'use client';

import { Button } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { Writer } from '../_write/Writer';
import { AddChooser } from './AddChooser';
import { AddFileDialog } from './AddFileDialog';
import { AddItemDialog } from './AddItemDialog';
import { AddPackageDialog } from './AddPackageDialog';
import { LIBRARY_COPY as C } from './copy';
import type { AddingState } from './useAdding';

/** Opens the question what to add. */
export function AddButton({ adding }: { adding: AddingState }): JSX.Element {
  return (
    <Button ref={adding.button} aria-haspopup="dialog" onClick={adding.open}>
      {C.add}
    </Button>
  );
}

/** First what to add, then the form for it. */
function Popup({ adding }: { adding: AddingState }): JSX.Element | null {
  const { asked, button, choose, write, added, addedPackage, close } = adding;
  if (asked === null) {
    return null;
  }
  const dialog = { onClose: close, returnFocus: button };
  if (asked === 'choose') {
    return (
      <AddChooser onKind={choose} onWrite={write} onPackage={() => choose('package')} {...dialog} />
    );
  }
  if (asked === 'package') {
    return <AddPackageDialog session={adding.packages} onAdded={addedPackage} {...dialog} />;
  }
  return asked === 'file' ? (
    <AddFileDialog onAdded={added} {...dialog} />
  ) : (
    <AddItemDialog kind={asked} onAdded={added} {...dialog} />
  );
}

/** What is open over the list: the question, a form, or the page that is being written. */
export function Adding({ adding }: { adding: AddingState }): JSX.Element {
  const { page } = adding;
  return (
    <>
      {page.open ? (
        <Writer
          title={page.open.title}
          pageId={page.open.pageId}
          renamed={page.renamed}
          onWritten={page.written}
          onClose={page.close}
          onLeave={page.leave}
          meanwhile={page.meanwhile}
        />
      ) : null}
      <Popup adding={adding} />
    </>
  );
}
