import 'server-only';
import type { JSX } from 'react';
import { loadSupport } from '../../../../_api/support';
import { problemOf } from '../../../_list/problem';
import { ProblemCard } from '../../../_list/ProblemCard';
import { HELP_PATH } from '../../../_menu/settings-entries';
import { PageNotFound } from '../../../_ui/pages';
import { toRow, type HelpView } from './view';

/** Draws a help page with what the API knows, or why it cannot be drawn. */
export async function helpPage(draw: (view: HelpView) => JSX.Element): Promise<JSX.Element> {
  const support = await loadSupport();
  if (support.ok) {
    const { writeTo, paid, requests } = support.data;
    return draw({ writeTo, paid, requests: requests.map((request) => toRow(request)) });
  }
  return support.kind === 'not_found' ? (
    <PageNotFound />
  ) : (
    <ProblemCard problem={problemOf(support)} rows="requests" clearHref={HELP_PATH} />
  );
}
