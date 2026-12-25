import { EmptyState } from '@open-lms/maker-ui';
import type { JSX, ReactNode } from 'react';
import { ActionLink } from '../_ui/parts';

interface PastEndProps {
  icon: ReactNode;
  /** The same list from its first page. */
  href: string;
}

/**
 * A later page with no rows: they were removed, or the address asks for too high a page. The list
 * itself may be far from empty, so it does not say that there is nothing.
 */
export function PastEnd({ icon, href }: PastEndProps): JSX.Element {
  return (
    <EmptyState
      icon={icon}
      title="This page is empty"
      body="There is nothing on this page of the list any more."
      action={<ActionLink href={href}>Go to the first page</ActionLink>}
    />
  );
}
