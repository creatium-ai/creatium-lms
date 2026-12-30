'use client';

import { OWN_FIELD_LIMITS, type OwnFieldList } from '@open-lms/contracts';
import { Button, EmptyState, PlusIcon, UsersIcon } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { ProblemCard } from '../../../../_list/ProblemCard';
import { VisuallyHidden } from '../../../../_ui/parts';
import { SettingsPageTop, SettingsStack } from '../../../../_ui/settings';
import type { ShellEntry } from '../../../../_ui/shell-model';
import { ChangeNotice } from '../../sign-in/_screen/ChangeNotice';
import { useChanges } from '../../sign-in/_screen/useChanges';
import { ADD } from '../_copy/form';
import * as C from '../_copy/screen';
import type { FieldsView } from '../_state/load';
import { FieldList } from './FieldList';
import * as S from './styles';
import { FieldDialogs, useAsking } from './FieldDialogs';
import { useOrder } from './useOrder';

export interface FieldsScreenProps {
  entry: ShellEntry;
  view: FieldsView;
}

function Fields({ entry, shown }: { entry: ShellEntry; shown: OwnFieldList }): JSX.Element {
  const changes = useChanges();
  const { asked, about } = useAsking(changes);
  const { list, said, move } = useOrder(shown, changes);
  const fields = list.items;
  const add = (
    <Button startIcon={<PlusIcon />} onClick={() => asked.ask({ kind: 'add' })}>
      {ADD.title}
    </Button>
  );
  return (
    <SettingsStack>
      <SettingsPageTop
        entry={entry}
        fact={C.LEAD}
        actions={fields.length < OWN_FIELD_LIMITS.fields ? add : null}
      />
      <ChangeNotice changes={changes} shown={shown} />
      <VisuallyHidden role="status">{said}</VisuallyHidden>
      <S.ListCard>
        {fields.length > 0 ? (
          <FieldList fields={fields} busy={changes.pending} onMove={move} onAsk={about} />
        ) : (
          <EmptyState icon={<UsersIcon />} {...C.EMPTY} />
        )}
      </S.ListCard>
      {fields.length > 0 ? <S.Soft>{C.countText(fields.length)}</S.Soft> : null}
      <FieldDialogs key={asked.times} {...{ asked, fields, changes }} />
    </SettingsStack>
  );
}

/** Settings > Fields for people: what the company keeps about people besides what the LMS does. */
export function FieldsScreen({ entry, view }: FieldsScreenProps): JSX.Element {
  if (view.kind === 'list') {
    return <Fields entry={entry} shown={view.list} />;
  }
  return (
    <SettingsStack>
      <SettingsPageTop entry={entry} />
      <ProblemCard rows={C.ROWS} clearHref={entry.path} problem={view.problem} />
    </SettingsStack>
  );
}
