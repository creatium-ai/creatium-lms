import { COMPANY_POLICY_LIMITS } from '@open-lms/contracts';
import {
  Button,
  ConfirmDialog,
  SectionCard,
  Switch,
  TextField,
  ToggleGroup,
} from '@open-lms/maker-ui';
import type { FormEvent, JSX } from 'react';
import { Form } from '../../sign-in/_screen/styles';
import { FORM } from '../_copy';
import { PolicyText } from './PolicyText';
import { PublishDialog } from './PublishDialog';
import * as S from './styles';
import type { PolicyFormState } from './usePolicyForm';

function Words({ form }: { form: PolicyFormState }): JSX.Element {
  const { draft, errors, set } = form;
  return draft.kind === 'page' ? (
    <PolicyText form={form} />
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
  const { isPublished, ending, changes, publish, saveDraft } = form;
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
      {ending ? (
        <>
          <Button variant="tertiary" disabled={pending} onClick={ending.ask}>
            {ending.words.button}
          </Button>
          <ConfirmDialog
            open={ending.asking}
            tone="danger"
            title={ending.words.title}
            message={ending.words.message}
            confirmLabel={ending.words.button}
            onClose={ending.close}
            onConfirm={ending.confirm}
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
        data-policy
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
            onChange={(kind) => set({ kind: kind === 'link' ? 'link' : 'page' })}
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
