'use client';

import GlobalStyles from '@mui/material/GlobalStyles';
import { Button, Lozenge, Notice } from '@open-lms/maker-ui';
import { useEffect, useRef, type JSX, type ReactNode, type RefObject } from 'react';
import { VisuallyHidden } from '../../../_ui/parts';
import { COPY } from './copy';
import * as S from './live-styles';
import { Failure, type Message } from './Outcome';
import { sentenceOf, unpublishedWords, type PartOf } from './unpublished';
import type { BrandDraft } from './use-brand';

/** The mark on a part that is not published. */
export const NotLiveYet = ({ unless }: { unless: boolean }): JSX.Element | null =>
  unless ? null : <Lozenge tone="warning">{COPY.notLive}</Lozenge>;

/** A title, marked while what is under it is not published. */
export function PartTitle(props: { children: ReactNode; isLive?: boolean }): JSX.Element {
  return (
    <S.Titled>
      {props.children}
      <NotLiveYet unless={props.isLive ?? true} />
    </S.Titled>
  );
}

function Buttons({ brand }: { brand: BrandDraft }): JSX.Element {
  return (
    <S.Actions>
      <Button variant="secondary" disabled={brand.busy} onClick={brand.undo}>
        {COPY.undo}
      </Button>
      <Button loading={brand.busy} busyLabel={COPY.publishing} onClick={() => void brand.publish()}>
        {COPY.publish}
      </Button>
    </S.Actions>
  );
}

function Waiting({ changes }: { changes: readonly PartOf[] }): JSX.Element {
  const { title, names } = unpublishedWords(changes);
  return (
    // The line for screen readers has these words already.
    <S.Words aria-hidden="true" data-many={changes.length > 1 || undefined}>
      <b>{title}</b>
      <span>: {names}</span>
    </S.Words>
  );
}

/** What waits to be published, or why it could not be, beside the two ways on. */
function Bar({ brand, failed }: { brand: BrandDraft; failed: Message }): JSX.Element {
  return (
    <S.Bar tone="warning" action={brand.changed ? <Buttons brand={brand} /> : null}>
      <GlobalStyles styles={{ html: { scrollPaddingTop: S.SCROLL_ROOM } }} />
      <div role="alert">{failed ? <Failure message={failed} /> : null}</div>
      {failed ? null : <Waiting changes={brand.changes} />}
    </S.Bar>
  );
}

/** For what is said after a press: the button that was pressed went away with the bar. */
function useFocusOn(message: Message): RefObject<HTMLDivElement | null> {
  const place = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (message) {
      place.current?.focus({ preventScroll: true });
    }
  }, [message]);
  return place;
}

/** A failure comes first, then what waits. What was done is said once nothing waits any more. */
function shownOf({ message, changed }: BrandDraft) {
  const failed = message?.tone === 'failed' ? message : null;
  const hasBar = changed || failed !== null;
  return { failed, hasBar, done: hasBar ? null : message };
}

/**
 * What of this page people see already, always in the same place: that all of it is live, what is
 * not yet, or what came of publishing it.
 */
export function LiveState({ brand }: { brand: BrandDraft }): JSX.Element {
  const { failed, done, hasBar } = shownOf(brand);
  const isCalm = !hasBar && !done;
  return (
    <S.Place data-live-state data-stays={isCalm ? undefined : true}>
      <S.Inside>
        <VisuallyHidden role="status" aria-label={COPY.state}>
          {brand.changed ? sentenceOf(brand.changes) : ''}
        </VisuallyHidden>
        {hasBar ? <Bar brand={brand} failed={failed} /> : null}
        {isCalm ? COPY.current : null}
        <S.Said ref={useFocusOn(done)} role="status" tabIndex={-1}>
          {done ? <Notice tone="info">{done.text}</Notice> : null}
        </S.Said>
      </S.Inside>
    </S.Place>
  );
}
