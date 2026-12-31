'use client';

import type { CaptionLanguage } from '@open-lms/contracts';
import { Button, ConfirmDialog, EmptyState } from '@open-lms/maker-ui';
import { useRef, useState, type JSX, type RefObject } from 'react';
import { When } from '../../settings/audit-log/_screen/When';
import { Open, OpenRow } from '../_upload/open-styles';
import * as S from '../_upload/styles';
import { CAPTIONS_COPY as C, languageName, removeTitle } from './captions-copy';
import { ACCEPT } from './accept';
import type { CaptionsDesk } from './useCaptions';
import type { SeenCaptions } from './useSeen';

interface PickerProps {
  picker: RefObject<HTMLInputElement | null>;
  seen: SeenCaptions | null;
  onFile: (file: File) => void;
}

/** The browser's own file picker. It outlives the row that opened it, which can go meanwhile. */
function Picker({ picker, seen, onFile }: PickerProps): JSX.Element {
  return (
    <input
      ref={picker}
      type="file"
      accept={ACCEPT}
      hidden
      tabIndex={-1}
      aria-label={seen === null ? C.file : `${C.file}: ${languageName(seen.language)}`}
      onChange={(event) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (file) {
          onFile(file);
        }
      }}
    />
  );
}

interface RowProps {
  language: CaptionLanguage;
  desk: CaptionsDesk;
  onReplace: () => void;
  onRemove: () => void;
}

function Row({ language, desk, onReplace, onRemove }: RowProps): JSX.Element {
  const name = languageName(language);
  const savedAt = desk.savedAt[language];
  const isBusy = desk.busy !== null;
  return (
    <OpenRow>
      <div>
        <S.FileName>{name}</S.FileName>
        {savedAt === undefined ? null : (
          <S.Soft>
            {C.saved} <When at={savedAt} showSeconds />
          </S.Soft>
        )}
      </div>
      <S.Buttons>
        <Button
          variant="secondary"
          aria-label={`${C.replace}: ${name}`}
          loading={desk.busy === language}
          disabled={isBusy}
          onClick={onReplace}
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
    </OpenRow>
  );
}

/** Opens the picker for one language, and sends the file with what was seen when it opened. */
function useReplace({ seen, replace }: CaptionsDesk) {
  const picker = useRef<HTMLInputElement>(null);
  const [opened, setOpened] = useState<SeenCaptions | null>(null);
  return {
    open: (language: CaptionLanguage) => {
      setOpened(seen(language));
      picker.current?.click();
    },
    picker: (
      <Picker
        picker={picker}
        seen={opened}
        onFile={(file) => (opened === null ? undefined : void replace(opened, file))}
      />
    ),
  };
}

interface QuestionProps {
  asked: SeenCaptions | null;
  isBusy: boolean;
  onClose: () => void;
  onRemove: (asked: SeenCaptions) => void;
}

function RemoveQuestion({ asked, isBusy, onClose, onRemove }: QuestionProps): JSX.Element {
  return (
    <ConfirmDialog
      open={asked !== null}
      tone="danger"
      title={asked === null ? '' : removeTitle(asked.language)}
      message={C.removeBody}
      confirmLabel={C.remove}
      cancelLabel={C.keep}
      loading={isBusy}
      onClose={onClose}
      onConfirm={() => (asked === null ? undefined : onRemove(asked))}
    />
  );
}

/** Asks before the captions of one language go, and keeps what was seen when it asked. */
function useRemove({ seen, remove }: CaptionsDesk) {
  const title = useRef<HTMLHeadingElement>(null);
  const [asked, setAsked] = useState<SeenCaptions | null>(null);
  return {
    title,
    asked,
    ask: (language: CaptionLanguage) => setAsked(seen(language)),
    close: () => setAsked(null),
    confirm: async (confirmed: SeenCaptions) => {
      const isGone = await remove(confirmed);
      setAsked(null);
      if (isGone) {
        // The row that was pressed is gone, and the focus with it.
        requestAnimationFrame(() => title.current?.focus());
      }
    },
  };
}

/** The languages the video has captions in, each with the ways to change it. */
export function CaptionsRows({ desk }: { desk: CaptionsDesk }): JSX.Element {
  const removal = useRemove(desk);
  const { open, picker } = useReplace(desk);
  return (
    <S.Body>
      <S.Title ref={removal.title} tabIndex={-1}>
        {C.languages}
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
              onReplace={() => open(language)}
              onRemove={() => removal.ask(language)}
            />
          ))}
        </Open>
      )}
      <RemoveQuestion
        asked={removal.asked}
        isBusy={desk.busy !== null}
        onClose={removal.close}
        onRemove={(seen) => void removal.confirm(seen)}
      />
      {picker}
    </S.Body>
  );
}
