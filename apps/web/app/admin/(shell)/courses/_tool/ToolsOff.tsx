import { EmptyState } from '@open-lms/maker-ui';
import type { JSX, ReactNode } from 'react';
import { OFF } from '../../settings/outside-tools/_copy/screen';
import { KindIcon } from '../_outline/KindIcon';

/** Stands where a tool would be chosen while this server opens none, with who can change that. */
export const ToolsOff = ({ action }: { action?: ReactNode }): JSX.Element => (
  <EmptyState icon={<KindIcon kind="lti" />} {...OFF} action={action} />
);
