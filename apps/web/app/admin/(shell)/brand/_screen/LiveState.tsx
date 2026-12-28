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
export const NotLiveYet = ({ unless }: { unless: boolean }): JSX.Element | null =>
  unless ? null : <VisuallyHidden>{COPY.notLive}</VisuallyHidden>;

function Header({ brand, undo }: { brand: BrandDraft; undo: () => void }) {
  return (
    <S.Place data-live-state>
      <PageHeader title={COPY.title} description={COPY.about} />
      <S.Waiting aria-hidden="true">{brand.changed ? COPY.notLive : null}</S.Waiting>
      <S.Actions>
        {brand.changed && (
          <Button variant="tertiary" disabled={brand.busy} onClick={undo}>
            {COPY.undo}
          </Button>
        )}
        <Button
          disabled={!brand.changed}
          loading={brand.busy}
          busyLabel={COPY.publishing}
          onClick={() => void brand.publish()}
        >
          {COPY.publish}
        </Button>
      </S.Actions>
      <VisuallyHidden role="status" aria-label={COPY.state}>
        {brand.changed ? sentenceOf(brand.changes) : ''}
      </VisuallyHidden>
    </S.Place>
  );
}
export function LiveState({ brand }: { brand: BrandDraft }): JSX.Element {
  const failed = brand.message?.tone === 'failed' ? brand.message : null;
  const done = failed || brand.changed ? null : brand.message;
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
  }, [done, failed, brand.changed]);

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
