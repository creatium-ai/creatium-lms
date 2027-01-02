'use client';

import type { LtiSharedCourse } from '@open-lms/contracts';
import { Button, Dialog } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { Copyable } from '../../../../../_ui/Copyable';
import { Stack } from '../../sign-in/_screen/styles';
import * as C from './copy';

/** What to enter at the other LMS, each part with a way to copy it. */
export function Ours({ shared }: { shared: LtiSharedCourse }): JSX.Element {
  return (
    <Stack>
      {C.OURS.map(({ part, label, copy }) => (
        <Copyable key={part} label={label} value={shared.ours[part]} copy={copy} />
      ))}
    </Stack>
  );
}

export interface AddressesDialogProps {
  open: boolean;
  shared: LtiSharedCourse;
  onClose: () => void;
}

export function AddressesDialog({ open, shared, onClose }: AddressesDialogProps): JSX.Element {
  return (
    <Dialog
      open={open}
      dividers
      title={C.addressesTitle(shared.name)}
      description={C.ADDRESSES_LEAD}
      onClose={onClose}
      actions={<Button onClick={onClose}>{C.DONE}</Button>}
    >
      <Ours shared={shared} />
    </Dialog>
  );
}
