import { EmptyState } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { ActionLink, Card } from '../../../_ui/parts';
import { PACKAGE_COPY as C } from './package-copy';

/** In place of an upload that this install would refuse. Its address still opens from a bookmark. */
export const PackagesOff = ({ href, label }: { href: string; label: string }): JSX.Element => (
  <Card>
    <EmptyState
      title={C.offTitle}
      body={C.offBody}
      action={<ActionLink href={href}>{label}</ActionLink>}
    />
  </Card>
);
