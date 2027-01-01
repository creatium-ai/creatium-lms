import { COMPANY_POLICY_LIMITS } from '@open-lms/contracts';
import {
  Button,
  ConfirmDialog,
  SectionCard,
  Switch,
  TextArea,
  TextField,
  ToggleGroup,
} from '@open-lms/maker-ui';
import type { FormEvent, JSX } from 'react';
import { Form } from '../../sign-in/_screen/styles';
import { FORM, REMOVE } from '../_copy';
import { PublishDialog } from './PublishDialog';
import * as S from './styles';
import type { PolicyFormState } from './usePolicyForm';

const TEXT_ROWS = 14;

function Words({ form }: { form: PolicyFormState }): JSX.Element {
  const { draft, errors, set } = form;
  return draft.kind === 'text' ? (
    <TextArea
      label={FORM.text}
      placeholder={FORM.textHint}
      hint={FORM.textNote}
      rows={TEXT_ROWS}
      value={draft.text}
      error={errors.text}
      onChange={(event) => set({ text: event.target.value })}
    />
  ) : (
    <TextField
      label={FORM.link}
      type="url"
      inputMode="url"
      placeholder={FORM.linkHint}
      hint={FORM.linkNote}
      value={draft.url}
      error={errors.url}
      onChange={(event) => set({ url: event.target.value })}
    />
  );
}

function Buttons({ form }: { form: PolicyFormState }): JSX.Element {
  const { isPublished, deleting, changes, publish, saveDraft } = form;
  const { pending } = changes;
  return (
    <S.Buttons>
      {/* The one button stays the same one while it saves, so the focus stays on it. */}
      <Button type="submit" loading={pending} busyLabel={FORM.saving} onClick={publish}>
        {isPublished ? FORM.save : FORM.publish}
      </Button>
      {isPublished ? null : (
        <Button variant="secondary" disabled={pending} onClick={saveDraft}>
          {FORM.draft}
        </Button>
      )}
      {deleting ? (
        <>
          <Button variant="tertiary" disabled={pending} onClick={deleting.ask}>
            {REMOVE.button}
          </Button>
          <ConfirmDialog
            open={deleting.asking}
            tone="danger"
            title={REMOVE.title}
            message={REMOVE.message}
            confirmLabel={REMOVE.button}
            onClose={deleting.close}
            onConfirm={deleting.confirm}
          />
        </>
      ) : null}
    </S.Buttons>
  );
}

/** What there is to say about a policy, and what can be done with it. */
export function PolicyForm({ form }: { form: PolicyFormState }): JSX.Element {
  const { draft, errors, set } = form;
  return (
    <SectionCard title={FORM.policy}>
      <Form
        noValidate
        aria-label={FORM.policy}
        onSubmit={(event: FormEvent) => event.preventDefault()}
      >
        <TextField
          label={FORM.title}
          placeholder={FORM.titleHint}
          value={draft.title}
          maxLength={COMPANY_POLICY_LIMITS.title}
          autoComplete="off"
          error={errors.title}
          onChange={(event) => set({ title: event.target.value })}
        />
        <S.Group>
          <S.GroupName>{FORM.what}</S.GroupName>
          <ToggleGroup
            aria-label={FORM.what}
            options={FORM.kinds}
            value={draft.kind}
            onChange={(kind) => set({ kind: kind === 'link' ? 'link' : 'text' })}
          />
        </S.Group>
        <Words form={form} />
        <Switch
          {...FORM.mustAccept}
          checked={draft.mustAccept}
          onChange={(mustAccept) => set({ mustAccept })}
        />
        <Buttons form={form} />
      </Form>
      <PublishDialog key={form.ask.times} form={form} />
    </SectionCard>
  );
}
