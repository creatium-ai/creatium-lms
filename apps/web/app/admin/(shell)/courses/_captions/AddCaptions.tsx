'use client';

import { CaptionLanguage, CAPTIONS_MAX_BYTES, MAX_CAPTION_LANGUAGES } from '@open-lms/contracts';
import { Button, FileDrop, SearchSelect } from '@open-lms/maker-ui';
import { useState, type FormEvent, type JSX } from 'react';
import * as S from '../_upload/styles';
import { ACCEPT } from './accept';
import { CAPTIONS_COPY as C, FILE_MESSAGES, languageName } from './captions-copy';
import type { CaptionsDesk } from './useCaptions';

function useAdd({ languages, seen, add, busy }: CaptionsDesk) {
  const [chosen, setLanguage] = useState<CaptionLanguage | null>(null);
  // Someone else can have added it since. Replacing theirs is for the list to do.
  const language = chosen !== null && languages.includes(chosen) ? null : chosen;
  const [file, setFile] = useState<File | null>(null);
  const [tried, setTried] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (language === null || file === null) {
      return;
    }
    // Only a language that is not listed gets here, so what was seen is that there are none.
    if (await add(seen(language), file)) {
      setLanguage(null);
    }
    setTried(false);
    // One that was refused has to be changed first, and then the browser wants it chosen again.
    setFile(null);
  };
  return { language, setLanguage, file, setFile, tried, submit, isSending: busy !== null };
}

const languagesLeft = ({ languages }: CaptionsDesk) =>
  CaptionLanguage.options
    .filter((language) => !languages.includes(language))
    .map((language) => ({ value: language, label: languageName(language) }));

/** One more language. What is chosen is sent only once both are there. */
export function AddCaptions({ desk }: { desk: CaptionsDesk }): JSX.Element {
  const add = useAdd(desk);
  if (desk.languages.length >= MAX_CAPTION_LANGUAGES) {
    return <S.Soft>{C.full}</S.Soft>;
  }
  return (
    <form noValidate aria-label={C.add} onSubmit={(event) => void add.submit(event)}>
      <S.Body>
        <SearchSelect
          label={C.language}
          placeholder={C.choose}
          searchLabel={C.search}
          options={languagesLeft(desk)}
          value={add.language}
          disabled={add.isSending}
          error={add.tried && add.language === null ? C.noLanguage : undefined}
          onChange={(value) => add.setLanguage(CaptionLanguage.parse(value))}
        />
        <FileDrop
          label={C.file}
          hint={C.hint}
          dropText={C.drop}
          buttonLabel={C.chooseFile}
          accept={ACCEPT}
          maxBytes={CAPTIONS_MAX_BYTES}
          messages={FILE_MESSAGES}
          disabled={add.isSending}
          error={add.tried && add.file === null ? C.noFile : undefined}
          value={add.file}
          onChange={add.setFile}
        />
        <S.Buttons>
          <Button type="submit" loading={add.isSending}>
            {C.add}
          </Button>
        </S.Buttons>
      </S.Body>
    </form>
  );
}
