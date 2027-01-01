import { Notice } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { ActionLink } from '../../../_ui/parts';

const SIGN_IN_SETTINGS = '/admin/settings/sign-in';
const words = (count: number): string =>
  count === 1 ? '1 person wants to join.' : `${count} people want to join.`;

/** People who proved a work address and wait for an admin. */
export const WaitingNotice = ({ count }: { count: number }): JSX.Element => (
  <Notice tone="info" action={<ActionLink href={SIGN_IN_SETTINGS}>Review</ActionLink>}>
    {words(count)}
  </Notice>
);
