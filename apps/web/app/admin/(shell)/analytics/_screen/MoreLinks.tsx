import type { JSX } from 'react';
import { ActionLink } from '../../../_ui/parts';
import { REPORTS, REPORTS_PATH } from '../reports/_copy';
import { LOG_PATH } from './address';
import { LOG_LINK } from './copy';

/** The other pages of Analytics, in one short row beside the title. */
export const MoreLinks = (): JSX.Element => (
  <>
    <ActionLink href={REPORTS_PATH}>{REPORTS}</ActionLink>
    <ActionLink href={LOG_PATH}>{LOG_LINK}</ActionLink>
  </>
);
