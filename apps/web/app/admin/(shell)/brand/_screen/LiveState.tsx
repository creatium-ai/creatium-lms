'use client';

import GlobalStyles from '@mui/material/GlobalStyles';
import { Button, Lozenge, Notice } from '@open-lms/maker-ui';
import { useEffect, useRef, type JSX, type ReactNode, type RefObject } from 'react';
import { VisuallyHidden } from '../../../_ui/parts';
import { COPY } from './copy';
import * as S from './live-styles';
import type { Message } from './Outcome';
import { unpublishedWords } from './unpublished';
import type { BrandDraft } from './use-brand';

/** A title, marked while what is under it is not published. */
export function PartTitle(props: { children: ReactNode; isLive: boolean }): JSX.Element {
  return (
    <S.Titled>
      {props.children}
      {props.isLive ? null : <Lozenge tone="warning">{COPY.notLive}</Lozenge>}
    </S.Titled>
  );
}

function Bar({ brand }: { brand: BrandDraft }): JSX.Element {
  const { title, names } = unpublishedWords(brand.changes);
  const buttons = (
    <S.Actions>
      <Button variant="secondary" disabled={brand.busy} onClick={brand.undo}>
        {COPY.undo}
      </Button>
      <Button loading={brand.busy} busyLabel={COPY.publishing} onClick={() => void brand.publish()}>
        {COPY.publish}
      </Button>
    </S.Actions>
  );
  return (
    <S.Bar tone="warning" action={buttons}>
      <GlobalStyles styles={{ html: { scrollPaddingTop: S.SCROLL_ROOM } }} />
      {/* The line for screen readers has these words already. */}
      <S.Words aria-hidden="true" data-many={brand.changes.length > 1 || undefined}>
        <b>{title}</b>
        <span>: {names}</span>
      </S.Words>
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

/**
 * What of this page people see already, always in the same place: that all of it is live, what is
 * not yet, or what came of publishing it.
 */
export function LiveState({ brand }: { brand: BrandDraft }): JSX.Element {
  const { changes, changed, message } = brand;
  const done = !changed && message?.tone === 'done' ? message : null;
  const { title, names } = unpublishedWords(changes);
  const isAllLive = !changed && !done;
  return (
    <S.Place data-live-state data-stays={isAllLive ? undefined : true}>
      <S.Inside>
        <VisuallyHidden role="status" aria-label={COPY.state}>
          {changed ? `${title}: ${names}` : ''}
        </VisuallyHidden>
        {changed ? <Bar brand={brand} /> : null}
        {isAllLive ? COPY.current : null}
        <S.Said ref={useFocusOn(done)} role="status" tabIndex={-1}>
          {done ? <Notice tone="info">{done.text}</Notice> : null}
        </S.Said>
      </S.Inside>
    </S.Place>
  );
}
