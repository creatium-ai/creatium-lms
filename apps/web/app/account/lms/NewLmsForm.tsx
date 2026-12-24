'use client';

import { CompanySignUpBody, CompanySlug } from '@open-lms/contracts';
import { Button, Notice, TextField } from '@open-lms/maker-ui';
import { useId, type JSX } from 'react';
import type { RefusedLms } from '../../_lms/wanted-lms';
import { ColorDots } from '../../admin/_brand/ColorDots';
import { ChooseButton, useDrop } from '../../admin/(shell)/brand/_screen/PictureButtons';
import { TouchButton } from '../../admin/_ui/TouchButton';
import { COPY, PROBLEMS, type Problem } from './copy';
import * as S from './styles';
import { useNewLms, type NewLms } from './use-new-lms';

const IN_A_FIELD: readonly Problem[] = ['name', 'slug', 'taken'];
const pictureOf = ({ logo }: NewLms): string | null =>
  logo && `data:${logo.contentType};base64,${logo.data}`;

const errorOf = ({ problem }: NewLms, ...here: Problem[]) =>
  problem && here.includes(problem) ? <span role="alert">{PROBLEMS[problem]}</span> : undefined;

function Named({ form, host }: { form: NewLms; host: string }): JSX.Element {
  const { slug, edit, alternative } = form.address;
  return (
    <>
      <TextField
        size="lg"
        label={COPY.name}
        placeholder={COPY.namePlaceholder}
        required
        autoFocus
        autoComplete="off"
        readOnly={form.busy}
        maxLength={CompanySignUpBody.shape.name.maxLength ?? undefined}
        value={form.name}
        error={errorOf(form, 'name')}
        onChange={(event) => form.update({ name: event.target.value })}
      />
      <TextField
        size="lg"
        label={COPY.address}
        placeholder={COPY.addressPlaceholder}
        required
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        readOnly={form.busy}
        maxLength={CompanySlug.maxLength ?? undefined}
        value={slug}
        hint={
          <span role="status">
            {alternative ? `This address is taken. Try ${alternative}.` : `${host}/${slug}`}
          </span>
        }
        error={errorOf(form, 'slug', 'taken')}
        onChange={(event) => edit(event.target.value)}
      />
    </>
  );
}

function Logo({ form }: { form: NewLms }): JSX.Element {
  const drop = useDrop(form.pick);
  const picture = pictureOf(form);
  const choose = picture === null ? COPY.choose : COPY.change;
  const small = { size: 'sm', disabled: form.busy } as const;
  return (
    <S.Group>
      <span>{COPY.logo}</span>
      <S.Logo {...drop}>
        <S.Thumb
          data-empty={picture === null || undefined}
          data-over={drop['data-over']}
          style={picture === null ? undefined : { background: form.color }}
        >
          {picture === null ? COPY.logo : <img src={picture} alt="" />}
        </S.Thumb>
        <ChooseButton
          label={choose}
          of={COPY.logo.toLowerCase()}
          render={(open, reading) => (
            <TouchButton {...small} variant="secondary" loading={reading} onClick={open}>
              {choose}
            </TouchButton>
          )}
          onFile={form.pick}
        />
        {picture === null ? null : (
          <TouchButton {...small} variant="tertiary" onClick={() => form.update({ logo: null })}>
            {COPY.remove}
          </TouchButton>
        )}
      </S.Logo>
    </S.Group>
  );
}

function MainColor({ form }: { form: NewLms }): JSX.Element {
  const id = useId();
  return (
    <S.Group>
      <span id={id}>{COPY.color}</span>
      <ColorDots
        labelledBy={id}
        value={form.color}
        logo={pictureOf(form)}
        disabled={form.busy}
        onChange={(color) => form.update({ color })}
      />
    </S.Group>
  );
}

export interface NewLmsFormProps {
  host: string;
  /** What could not be made a moment ago, to go on from. */
  refused?: RefusedLms;
}

/** One small form. The sign-in has proven the email, so there is no code to type. */
export function NewLmsForm({ host, refused }: NewLmsFormProps): JSX.Element {
  const form = useNewLms(refused);
  const { problem, busy } = form;
  return (
    <form
      method="post"
      onSubmit={(event) => {
        event.preventDefault();
        void form.create();
      }}
    >
      <S.Card>
        <Named form={form} host={host} />
        <Logo form={form} />
        <MainColor form={form} />
        {problem && !IN_A_FIELD.includes(problem) ? (
          <div role="alert">
            <Notice tone="warning">{PROBLEMS[problem]}</Notice>
          </div>
        ) : null}
        <Button type="submit" size="lg" loading={busy} busyLabel={COPY.creating}>
          {COPY.create}
        </Button>
      </S.Card>
    </form>
  );
}
