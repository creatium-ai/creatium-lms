import { Button, EmptyState, UsersIcon } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { PastEnd } from '../../../_list/PastEnd';
import { Wrap } from '../_course/styles';
import { AMONG_COPY, LEARNERS_COPY as C, nobody, SHOW_ALL } from './learners-copy';
import type { Listed } from './load';
import type { useLearnerList } from './useLearnerList';
import { pageHref } from './usePages';

export interface NoLearnersProps {
  view: Listed;
  list: ReturnType<typeof useLearnerList>;
  canEnrol: boolean;
}

/** Nobody is on this page, among those the filters leave, or in the course at all. */
export function NoLearners({ view, list, canEnrol }: NoLearnersProps): JSX.Element {
  const icon = <UsersIcon />;
  const { among = null, status, after } = view;
  if (after !== null) {
    return <PastEnd icon={icon} href={pageHref(list.address, null)} />;
  }
  if (status === 'all' && among === null) {
    const body = canEnrol ? C.emptyCanEnrol : C.emptyReadOnly;
    return <EmptyState icon={icon} title={C.emptyTitle} body={body} />;
  }
  const everyone = (
    <Button variant="secondary" onClick={list.everyone}>
      {SHOW_ALL}
    </Button>
  );
  const title = among?.gone ? AMONG_COPY.gone : nobody(status, among);
  return <EmptyState icon={icon} title={<Wrap>{title}</Wrap>} action={everyone} />;
}
