'use client';

import type { OwnField, Person } from '@open-lms/contracts';
import { Avatar, SectionCard } from '@open-lms/maker-ui';
import type { JSX, ReactNode } from 'react';
import { TouchButton } from '../../../_ui/TouchButton';
import { nameOf } from '../_copy/people';
import { ActionMessage } from './ActionMessage';
import { EditForm } from './EditForm';
import { EmailText, isLongEmail } from './EmailText';
import * as L from './layout';
import { useFocusBack } from './useFocusBack';
import type { PersonChanges } from './usePersonChanges';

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
  /** The company's own fields, which are changed with the name. */
  fields: readonly OwnField[];
  editing: boolean;
  onEditing: (editing: boolean) => void;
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
  const { person, canEdit, changes, fields, editing, onEditing, back, notes } = props;
  const edit = useFocusBack(editing);
  const button = (
    <TouchButton
      ref={edit}
      variant="secondary"
      disabled={changes.pending !== null}
      onClick={() => onEditing(true)}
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
          <EditForm {...{ person, changes, fields }} onClose={() => onEditing(false)} />
        </SectionCard>
      ) : null}
    </>
  );
}
