'use client';

import { PEOPLE_LIMITS, type Person } from '@open-lms/contracts';
import { Avatar, SectionCard, TextField } from '@open-lms/maker-ui';
import { useEffect, useState, type JSX, type ReactNode } from 'react';
import { SavedByOthers } from '../../../_form/SavedByOthers';
import { TouchButton } from '../../../_ui/TouchButton';
import { nameOf } from '../_copy/people';
import { EMAIL_FIXED_HINT } from '../_copy/reasons';
import { ActionMessage } from './ActionMessage';
import { EmailText, isLongEmail } from './EmailText';
import * as L from './layout';
import * as S from './styles';
import { useEditForm, type EditFormProps } from './useEditForm';
import { useFocusBack } from './useFocusBack';
import type { PersonChanges } from './usePersonChanges';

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

function EditForm(props: EditFormProps): JSX.Element {
  const { person, changes, onClose } = props;
  const form = useEditForm(props);
  const saving = changes.pending?.kind === 'edit';
  const { inputs } = form;
  useEffect(() => inputs.displayName.current?.focus(), [inputs]);
  return (
    <S.Form onSubmit={(event) => void form.submit(event)} noValidate aria-label="Edit details">
      <TextField
        ref={inputs.displayName}
        label="Name"
        value={form.name}
        maxLength={PEOPLE_LIMITS.displayName}
        autoComplete="off"
        error={form.errors.displayName}
        onChange={(event) => form.setName(event.target.value)}
      />
      <TextField
        ref={inputs.email}
        label="Email"
        type="email"
        value={form.email}
        maxLength={PEOPLE_LIMITS.email}
        autoComplete="off"
        readOnly={person.hasSignedIn}
        hint={person.hasSignedIn ? EMAIL_FIXED_HINT : undefined}
        error={form.errors.email}
        onChange={(event) => form.setEmail(event.target.value)}
      />
      <SavedByOthers what="person" theirs={form.theirs} />
      <EditButtons saving={saving} onClose={onClose} />
    </S.Form>
  );
}

/** Their name with the email under it, or the email alone. */
function WhoItIs({ person: { displayName, email } }: { person: Person }): JSX.Element {
  const shown = <EmailText email={email} />;
  return (
    <L.HeadText>
      {displayName === null ? (
        <L.HeadName data-size={isLongEmail(email) ? 'long' : undefined}>{shown}</L.HeadName>
      ) : (
        <>
          <L.HeadName>{displayName}</L.HeadName>
          <L.HeadLine>{shown}</L.HeadLine>
        </>
      )}
    </L.HeadText>
  );
}

export interface DetailsSectionProps {
  person: Person;
  canEdit: boolean;
  changes: PersonChanges;
  /** Over the name: the way back. */
  back: ReactNode;
  /** Under the name: what there is to know before anything else. */
  notes: ReactNode;
}

/**
 * Who the person is. Their details open for editing right under the name, and focus returns to
 * "Edit details" when that ends.
 */
export function DetailsSection(props: DetailsSectionProps): JSX.Element {
  const { person, canEdit, changes, back, notes } = props;
  const [editing, setEditing] = useState(false);
  const edit = useFocusBack(editing);
  const button = (
    <TouchButton
      ref={edit}
      variant="secondary"
      disabled={changes.pending !== null}
      onClick={() => setEditing(true)}
    >
      Edit details
    </TouchButton>
  );
  const name = nameOf({ name: person.displayName, email: person.email });
  return (
    <>
      <L.Top>
        {back}
        <L.Head>
          <Avatar name={name} />
          <WhoItIs person={person} />
          {canEdit && !editing ? button : null}
        </L.Head>
        <ActionMessage changes={changes} place="details" />
      </L.Top>
      {notes}
      {editing ? (
        <SectionCard title="Details">
          <EditForm person={person} changes={changes} onClose={() => setEditing(false)} />
        </SectionCard>
      ) : null}
    </>
  );
}
