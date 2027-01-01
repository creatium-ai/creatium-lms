'use client';

import { Button, Checkbox, Dialog, Notice, Select } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { ASSIGN_COPY } from '../_assigned/assign-copy';
import { AudiencePicker } from '../_assigned/AudiencePicker';
import * as S from '../_assigned/styles';
import { DueField } from '../_due/DueField';
import { CATEGORY_COPY as C, countText, refusedText } from './copy';
import { useAssignCategory, type AssignCategory } from './useAssignCategory';

/** What it would do. Both regions stay in the page, so the answer is read out. */
function Counted({ assign }: { assign: AssignCategory }): JSX.Element {
  const { count, chosen, failure } = assign;
  const refused = failure ?? (count === null || count.kind === 'counted' ? null : count);
  return (
    <div>
      <div role="status">
        {chosen && count === null ? <S.Text>{C.counting}</S.Text> : null}
        {count?.kind === 'counted' ? <S.Count>{countText(count)}</S.Count> : null}
      </div>
      <div role="alert">
        {refused === null ? null : <Notice tone="warning">{refusedText(refused)}</Notice>}
      </div>
    </div>
  );
}

interface FieldsProps {
  assign: AssignCategory;
  categories: readonly string[];
}

function Fields({ assign, categories }: FieldsProps): JSX.Element {
  const { choice, saving, choose, due } = assign;
  return (
    <S.Stack>
      <Select
        label={C.category}
        placeholder={C.choose}
        options={categories.map((name) => ({ value: name, label: name }))}
        value={choice.category}
        disabled={saving}
        onChange={(category) => choose({ category })}
      />
      <AudiencePicker picked={choice.who} disabled={saving} onPick={(who) => choose({ who })} />
      {choice.who?.kind === 'unit' ? (
        <Checkbox
          label={ASSIGN_COPY.below}
          checked={choice.includeBelow}
          disabled={saving}
          onChange={(includeBelow) => choose({ includeBelow })}
        />
      ) : null}
      <DueField withDays due={due} disabled={saving} />
      <Counted assign={assign} />
    </S.Stack>
  );
}

export interface AssignCategoryDialogProps {
  categories: readonly string[];
  /** The category it is opened for. */
  opened?: string;
  onSaved: (category: string, who: string, created: boolean) => void;
  onClose: () => void;
}

/** Asks for a category and who gets it, and says how much that is before saving. */
export function AssignCategoryDialog(props: AssignCategoryDialogProps): JSX.Element {
  const { categories, opened, onSaved, onClose } = props;
  const assign = useAssignCategory(opened, onSaved);
  const { count, saving, save } = assign;
  const ready = count?.kind === 'counted' && count.assigned === undefined;
  return (
    <Dialog
      open
      title={C.assign}
      busy={saving}
      onClose={onClose}
      actions={
        <>
          <Button variant="tertiary" disabled={saving} onClick={onClose}>
            {C.cancel}
          </Button>
          <Button
            loading={saving}
            busyLabel={C.saving}
            disabled={!ready}
            onClick={() => void save()}
          >
            {C.save}
          </Button>
        </>
      }
    >
      <Fields assign={assign} categories={categories} />
    </Dialog>
  );
}
