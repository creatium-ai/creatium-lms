'use client';

import type { PageBlock, PageDoc } from '@open-lms/contracts';
import { useMemo, type JSX } from 'react';
import { PageBody } from '../../../../../_page/PageBody';
import { VERSION_COPY as C } from '../../_copy/course-page';
import { pictureAt } from '../pages-client';
import { Only } from './history-styles';
import { changesIn, type Stretch } from './version-diff';

interface Props {
  version: PageDoc;
  now: PageDoc;
  /** How a part is drawn here, where nothing plays. */
  still: (block: PageBlock) => PageBlock;
}

function countOf(stretches: readonly Stretch[], from: Stretch['from']): number {
  return stretches
    .filter((stretch) => stretch.from === from)
    .reduce((sum, { blocks }) => sum + blocks.length, 0);
}

/** An earlier version and the page as it is, as one: what only one of them has is marked so. */
export function VersionChanges({ version, now, still }: Props): JSX.Element {
  const stretches = useMemo(() => changesIn(version, now), [version, now]);
  const [onlyThen, onlyNow] = [countOf(stretches, 'version'), countOf(stretches, 'now')];
  return (
    <>
      <p role="status">{onlyThen + onlyNow === 0 ? C.same : C.differs(onlyThen, onlyNow)}</p>
      {stretches.map(({ from, blocks }, at) => {
        const part = (
          <PageBody
            key={at}
            doc={{ type: 'doc', content: blocks.map((block) => still(block)) }}
            pictureAt={pictureAt}
          />
        );
        return from === 'both' ? (
          part
        ) : (
          <Only key={at} role="group" aria-label={C.only[from]} data-from={from}>
            <strong>{C.only[from]}</strong>
            {part}
          </Only>
        );
      })}
    </>
  );
}
