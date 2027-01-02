'use client';

import { Button, PageHeader, Notice } from '@open-lms/maker-ui';
import { useEffect, useRef, type JSX } from 'react';
import { VisuallyHidden } from '../../../_ui/parts';
import { COPY } from './copy';
import * as S from './live-styles';
import { Failure } from './Outcome';
import { sentenceOf } from './unpublished';
import type { BrandDraft } from './use-brand';

/** Keep each part's state available without adding badges to the cards. */
export const NotLiveYet = ({ unless, id }: { unless: boolean; id?: string }): JSX.Element | null =>
  unless ? null : <VisuallyHidden id={id}>{COPY.notLive}</VisuallyHidden>;

function Header({ brand, undo }: { brand: BrandDraft; undo: () => void }) {
  const waits = brand.toPublish.length > 0;
  return (
    <S.Place data-live-state>
      <PageHeader title={COPY.title} />
      <S.Waiting aria-hidden="true">{waits ? COPY.notLive : null}</S.Waiting>
      <S.Actions>
        {waits && (
          <Button variant="tertiary" disabled={brand.busy} onClick={undo}>
            {COPY.undo}
          </Button>
        )}
        {(waits || brand.busy) && (
          <Button
            loading={brand.busy}
            busyLabel={COPY.publishing}
            onClick={() => void brand.publish()}
          >
            {COPY.publish}
          </Button>
        )}
      </S.Actions>
      <VisuallyHidden role="status" aria-label={COPY.state}>
        {waits ? sentenceOf(brand.toPublish) : ''}
      </VisuallyHidden>
    </S.Place>
  );
}
export function LiveState({ brand }: { brand: BrandDraft }): JSX.Element {
  const failed = brand.message?.tone === 'failed' ? brand.message : null;
  const waits = brand.toPublish.length > 0;
  const done = failed || waits ? null : brand.message;
  const status = useRef<HTMLDivElement>(null);
  const alert = useRef<HTMLDivElement>(null);
  const undoing = useRef(false);

  useEffect(() => {
    // Undo disappears even when a lost reply leaves the very same warning in place.
    const target = failed ? alert.current : status.current;
    if (done || undoing.current) {
      target?.focus({ preventScroll: true });
    }
    if (done || failed) {
      target?.scrollIntoView?.({ block: 'nearest', behavior: 'instant' });
    }
    undoing.current = false;
  }, [done, failed, waits]);

  return (
    <>
      <Header
        brand={brand}
        undo={() => {
          undoing.current = true;
          brand.undo();
        }}
      />
      <S.Said ref={status} role="status" tabIndex={-1}>
        {done && <Notice tone="info">{done.text}</Notice>}
      </S.Said>
      <S.Said ref={alert} role="alert" tabIndex={-1}>
        {failed && (
          <Notice tone="neutral">
            <Failure message={failed} />
          </Notice>
        )}
      </S.Said>
    </>
  );
}
