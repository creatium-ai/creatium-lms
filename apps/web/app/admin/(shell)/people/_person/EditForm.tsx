import { PEOPLE_LIMITS } from '@open-lms/contracts';
import { TextField } from '@open-lms/maker-ui';
import { useEffect, type JSX } from 'react';
import { SavedByOthers } from '../../../_form/SavedByOthers';
import { TouchButton } from '../../../_ui/TouchButton';
import { EMAIL_FIXED_HINT } from '../_copy/reasons';
import { OwnInputs } from './OwnInputs';
import * as S from './styles';
import { WorkInputs } from './WorkInputs';
import { useEditForm, type EditForm as Form, type EditFormProps } from './useEditForm';

function EditButtons({ saving, onClose }: { saving: boolean; onClose: () => void }): JSX.Element {
  return (
    <S.Buttons>
      <TouchButton type="submit" loading={saving} busyLabel="Saving">
        Save
      </TouchButton>
      <TouchButton variant="secondary" disabled={saving} onClick={onClose}>
        Cancel
      </TouchButton>
    </S.Buttons>
  );
}

interface NameAndEmailProps {
  form: Form;
  isEmailFixed: boolean;
}

function NameAndEmail({ form, isEmailFixed }: NameAndEmailProps): JSX.Element {
  return (
    <S.Pairs>
      <TextField
        id={form.idOf('displayName')}
        label="Name"
        value={form.values.displayName}
        maxLength={PEOPLE_LIMITS.displayName}
        autoComplete="off"
        error={form.errors.displayName}
        onChange={(event) => form.set('displayName', event.target.value)}
      />
      <TextField
        id={form.idOf('email')}
        label="Email"
        type="email"
        value={form.values.email}
        maxLength={PEOPLE_LIMITS.email}
        autoComplete="off"
        readOnly={isEmailFixed}
        hint={isEmailFixed ? EMAIL_FIXED_HINT : undefined}
        error={form.errors.email}
        onChange={(event) => form.set('email', event.target.value)}
      />
    </S.Pairs>
  );
}

/** A person's name, email, work and the company's own fields, saved together. */
export function EditForm(props: EditFormProps): JSX.Element {
  const { person, changes, onClose } = props;
  const form = useEditForm(props);
  const saving = changes.pending?.kind === 'edit';
  const first = form.idOf('displayName');
  useEffect(() => document.getElementById(first)?.focus(), [first]);
  return (
    <S.Form
      data-wide={person.work !== undefined || form.fields.length > 0 || undefined}
      onSubmit={(event) => void form.submit(event)}
      noValidate
      aria-label="Edit details"
    >
      <NameAndEmail form={form} isEmailFixed={person.hasSignedIn} />
      {person.work ? <WorkInputs form={form} personId={person.id} /> : null}
      <OwnInputs form={form} />
      <SavedByOthers what="person" theirs={form.theirs} />
      <EditButtons saving={saving} onClose={onClose} />
    </S.Form>
  );
}
