'use client';

import type { CaptionLanguage } from '@open-lms/contracts';
import { Button, ConfirmDialog, EmptyState } from '@open-lms/maker-ui';
import { useRef, useState, type JSX } from 'react';
import { Open, OpenRow } from '../_upload/open-styles';
import * as S from '../_upload/styles';
import { CAPTIONS_COPY as C, languageName, removeTitle } from './captions-copy';
import { ACCEPT } from './accept';
import type { CaptionsDesk } from './useCaptions';

interface RowProps {
  language: CaptionLanguage;
  desk: CaptionsDesk;
  onRemove: () => void;
}

function Row({ language, desk, onRemove }: RowProps): JSX.Element {
  const picker = useRef<HTMLInputElement>(null);
  const name = languageName(language);
  const isBusy = desk.busy !== null;
  return (
    <OpenRow>
      <div>
        <S.FileName>{name}</S.FileName>
      </div>
      <S.Buttons>
        <Button
          variant="secondary"
          aria-label={`${C.replace}: ${name}`}
          loading={desk.busy === language}
          disabled={isBusy}
          onClick={() => picker.current?.click()}
        >
          {C.replace}
        </Button>
        <Button
          variant="secondary"
          aria-label={`${C.remove}: ${name}`}
          disabled={isBusy}
          onClick={onRemove}
        >
          {C.remove}
        </Button>
      </S.Buttons>
      <input
        ref={picker}
        type="file"
        accept={ACCEPT}
        hidden
        tabIndex={-1}
        aria-label={`${C.file}: ${name}`}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) {
            void desk.send(language, file);
          }
        }}
      />
    </OpenRow>
  );
}

/** The languages the video has captions in, each with the ways to change it. */
export function CaptionsRows({ desk }: { desk: CaptionsDesk }): JSX.Element {
  const title = useRef<HTMLHeadingElement>(null);
  const [asked, setAsked] = useState<CaptionLanguage | null>(null);
  const remove = async (language: CaptionLanguage) => {
    const isGone = await desk.remove(language);
    setAsked(null);
    if (isGone) {
      // The row that was pressed is gone, and the focus with it.
      requestAnimationFrame(() => title.current?.focus());
    }
  };
  return (
    <S.Body>
      <S.Title ref={title} tabIndex={-1}>
        {C.title}
      </S.Title>
      {desk.languages.length === 0 ? (
        <EmptyState title={C.none} />
      ) : (
        <Open>
          {desk.languages.map((language) => (
            <Row
              key={language}
              language={language}
              desk={desk}
              onRemove={() => setAsked(language)}
            />
          ))}
        </Open>
      )}
      <ConfirmDialog
        open={asked !== null}
        tone="danger"
        title={asked === null ? '' : removeTitle(asked)}
        message={C.removeBody}
        confirmLabel={C.remove}
        cancelLabel={C.keep}
        loading={desk.busy !== null}
        onClose={() => setAsked(null)}
        onConfirm={() => (asked === null ? undefined : void remove(asked))}
      />
    </S.Body>
  );
}
