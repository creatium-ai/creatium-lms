'use client';

import type { WorkDetails } from '@open-lms/contracts';
import { useId, type JSX } from 'react';
import { statusLine } from '../_copy/people';
import { DIRECT_MANAGER, START_DATE, WORK_TITLE } from '../_copy/work';
import { PersonLink } from '../_pick/PersonLink';
import * as L from './layout';
import { dayText } from './own-facts';
import * as S from './styles';
import { managerName } from './work-values';

/** Who a person reports to and since when they work here. Nothing when neither is known. */
export function WorkSection({ work }: { work: WorkDetails }): JSX.Element | null {
  const title = useId();
  const { directManager, startDate } = work;
  if (!directManager && !startDate) {
    return null;
  }
  return (
    <L.SideBlock aria-labelledby={title}>
      <L.SideTitle id={title}>{WORK_TITLE}</L.SideTitle>
      <S.OwnFacts>
        {directManager ? (
          <div>
            <dt>{DIRECT_MANAGER}</dt>
            <dd>
              <PersonLink id={directManager.id} name={managerName(directManager)} />
              {directManager.status === 'deactivated' ? (
                <S.Small as="span"> {statusLine('deactivated')}</S.Small>
              ) : null}
            </dd>
          </div>
        ) : null}
        {startDate ? (
          <div>
            <dt>{START_DATE}</dt>
            <dd>{dayText(startDate)}</dd>
          </div>
        ) : null}
      </S.OwnFacts>
    </L.SideBlock>
  );
}
