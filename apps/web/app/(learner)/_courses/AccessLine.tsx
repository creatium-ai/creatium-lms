import type { JSX } from 'react';
import { accessWords, type Access } from './access';

/** "Open until Jan 14, 2027", or that it ended. Nothing without an end. */
export function AccessLine({ access }: { access: Access | null }): JSX.Element | null {
  if (access === null) {
    return null;
  }
  const Words = access.ended ? 'strong' : 'span';
  return <Words data-access>{accessWords(access)}</Words>;
}

/** The same after other facts on their line. */
export const AndAccess = ({ access }: { access: Access | null }): JSX.Element | null =>
  access === null ? null : (
    <>
      {' · '}
      <AccessLine access={access} />
    </>
  );
