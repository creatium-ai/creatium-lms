'use client';

import { Button } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { CoverPicker } from '../_cover/CoverPicker';
import type { Making } from '../_cover/useMaking';
import type { Reading } from '../_cover/useReading';
import { MEANWHILE_COPY as C } from './form-copy';
import type { TheirChanges } from './their-changes';
import type { useCourseForm } from './useCourseForm';
import type { useSavedCover } from './useSavedCover';

export interface SavedCoverProps {
  /** The name it has now: the default picture stays with it while another is typed. */
  title: string;
  cover: ReturnType<typeof useSavedCover>;
  reading: Reading;
  making: Making | null;
  theirs: TheirChanges | null;
  form: Pick<ReturnType<typeof useCourseForm>, 'values' | 'busy' | 'set'>;
}

export function SavedCover(props: SavedCoverProps): JSX.Element {
  const { title, cover, reading, making, theirs, form } = props;
  const isTheirsNew = theirs?.clashes.some(({ label }) => label === C.picture) === true;
  const keep = () => {
    reading.drop();
    making?.drop();
    cover.keepSaved();
    form.set({ coverPhoto: '' });
  };
  return (
    <>
      <CoverPicker
        wide
        title={title}
        photo={cover.photoOf(form.values)}
        own={cover.own}
        disabled={form.busy}
        onPhoto={(coverPhoto) => form.set({ coverPhoto })}
        reading={reading}
        making={making}
      />
      {isTheirsNew && cover.hasUpload && cover.saved ? (
        <Button
          type="button"
          variant="secondary"
          size="lg"
          disabled={form.busy}
          onClick={keep}
          startIcon={
            <img src={cover.saved} width={56} height={32} alt="" style={{ objectFit: 'cover' }} />
          }
        >
          {C.keep}
        </Button>
      ) : null}
    </>
  );
}
