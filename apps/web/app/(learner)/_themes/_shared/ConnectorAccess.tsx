import { Notice } from '@open-lms/maker-ui';
import { useState, type JSX, type ReactNode } from 'react';
import { LEARNER_COPY } from '../../_ui/state-copy';

interface Props {
  children: (onDeactivated: () => void) => ReactNode;
}

/** Removes the connector controls while the refreshed page checks the account. */
export function ConnectorAccess({ children }: Props): JSX.Element {
  const [deactivated, setDeactivated] = useState(false);
  return deactivated ? (
    <Notice tone="warning" role="alert">
      {LEARNER_COPY.deactivated.title}
    </Notice>
  ) : (
    <>{children(() => setDeactivated(true))}</>
  );
}
