'use client';

import type { HandInWay } from '@open-lms/contracts';
import { Button, RadioGroup, TextArea, TextField } from '@open-lms/maker-ui';
import type { FormEvent, JSX } from 'react';
import { ASSIGNMENT_COPY as C, TROUBLE, WAY_LABEL } from './copy';
import { FilesPart } from './FilesPart';
import { PEER_COPY } from './peer-copy';
import * as S from './styles';
import type { HandIns } from './use-hand-ins';

const MAX_TEXT = 5000;
const MAX_ADDRESS = 2048;

type Fields = Pick<HandIns, 'draft' | 'change' | 'trouble' | 'isSending'>;

const TextWork = ({ draft, change, trouble, isSending }: Fields): JSX.Element => (
  <TextArea
    label={<S.Prompt>{C.text}</S.Prompt>}
    placeholder={C.textExample}
    rows={6}
    maxLength={MAX_TEXT}
    value={draft.text}
    disabled={isSending}
    error={trouble === 'no_text' ? TROUBLE.no_text : undefined}
    onChange={(event) => change({ text: event.target.value })}
  />
);

const LinkWork = ({ draft, change, trouble, isSending }: Fields): JSX.Element => (
  <TextField
    type="url"
    label={<S.Prompt>{C.link}</S.Prompt>}
    placeholder={C.linkExample}
    hint={C.linkHint}
    maxLength={MAX_ADDRESS}
    autoComplete="off"
    value={draft.link}
    disabled={isSending}
    error={trouble === 'no_link' ? TROUBLE.no_link : undefined}
    onChange={(event) => change({ link: event.target.value })}
  />
);

const FIELD = { text: TextWork, link: LinkWork } as const;

interface HandInFormProps {
  work: HandIns;
  accepts: readonly HandInWay[];
  /** Where files can come beside the answer. */
  filesAt: string | null;
  /** Other learners read it, and are not told whose it is. */
  isForPeers?: boolean;
}

/** One version to hand in. Where there is more than one way, the learner chooses. */
export function HandInForm(props: HandInFormProps): JSX.Element {
  const { work, accepts, filesAt, isForPeers } = props;
  const { draft, change, isSending, mine, files } = work;
  const Field = FIELD[draft.way];
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void work.send();
  };
  return (
    <S.Form noValidate onSubmit={submit}>
      {accepts.length > 1 ? (
        <RadioGroup
          label={<S.Prompt>{C.way}</S.Prompt>}
          orientation="horizontal"
          options={accepts.map((way) => ({ value: way, label: WAY_LABEL[way] }))}
          value={draft.way}
          disabled={isSending}
          onChange={(value) => change({ way: value === 'link' ? 'link' : 'text' })}
        />
      ) : null}
      {isForPeers ? <S.Quiet>{PEER_COPY.hint}</S.Quiet> : null}
      <Field {...work} />
      {filesAt === null ? null : (
        <FilesPart files={files} attemptId={filesAt} disabled={isSending} />
      )}
      <Button
        type="submit"
        size="lg"
        loading={isSending}
        busyLabel={C.sending}
        disabled={files.isBusy}
      >
        {mine?.items.some(({ earlierRound }) => !earlierRound) ? C.sendAgain : C.send}
      </Button>
    </S.Form>
  );
}
