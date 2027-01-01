import type { JSX } from 'react';
import { ActionLink } from '../../../_ui/parts';
import { atRiskHref } from '../_at-risk/address';
import { AT_RISK_COPY } from '../_at-risk/copy';
import { REPORTS, REPORTS_PATH } from '../reports/_copy';
import { LOG_PATH } from './address';
import { LOG_LINK } from './copy';

/** The other pages of Analytics, in one short row beside the title. */
export const MoreLinks = ({ team }: { team: string | null }): JSX.Element => (
  <>
    <ActionLink href={atRiskHref({ team, after: null })}>{AT_RISK_COPY.title}</ActionLink>
    <ActionLink href={REPORTS_PATH}>{REPORTS}</ActionLink>
    <ActionLink href={LOG_PATH}>{LOG_LINK}</ActionLink>
  </>
);
