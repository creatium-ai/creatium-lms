import type { OwnField } from '@open-lms/contracts';
import type { JSX } from 'react';
import { useAsk, type Ask } from '../../sign-in/_screen/useAsk';
import type { Changes } from '../../sign-in/_screen/useChanges';
import { askUseAction } from '../_actions/actions';
import type { InUse } from '../_actions/delete-field';
import { reasonText } from '../_copy/reasons';
import { DeleteField } from './DeleteField';
import { AddField, ChangeField } from './FieldFormDialog';

type Asked =
  | { kind: 'add' }
  | { kind: 'change'; field: OwnField }
  | { kind: 'delete'; field: OwnField; use: InUse };

/** Which dialog is open. How many people have something in a field is read before it is asked. */
export function useAsking(changes: Changes) {
  const asked = useAsk<Asked>();
  const askDelete = async (field: OwnField): Promise<void> => {
    const use = await changes.run(() => askUseAction(field.id));
    if (use?.kind === 'people') {
      asked.ask({ kind: 'delete', field, use });
    } else if (use) {
      changes.say({ tone: 'problem', text: reasonText(use.reason, use.requestId) });
    }
  };
  const about = (kind: 'change' | 'delete', field: OwnField): void =>
    kind === 'change' ? asked.ask({ kind, field }) : void askDelete(field);
  return { asked, about };
}

export interface FieldDialogsProps {
  asked: Ask<Asked>;
  fields: readonly OwnField[];
  changes: Changes;
}

/** The one dialog that was asked for. It is made new each time, so nothing is left in it. */
export function FieldDialogs(props: FieldDialogsProps): JSX.Element | null {
  const { asked: ask, fields, changes } = props;
  const { asked, open, close } = ask;
  if (asked === null) {
    return null;
  }
  const shared = { open, changes, onClose: close };
  if (asked.kind === 'delete') {
    return <DeleteField {...shared} field={asked.field} use={asked.use} />;
  }
  const own = asked.kind === 'change' ? asked.field : null;
  const others = fields.filter(({ id }) => id !== own?.id).map(({ name }) => name);
  return own ? (
    <ChangeField {...shared} field={own} others={others} />
  ) : (
    <AddField {...shared} others={others} />
  );
}
