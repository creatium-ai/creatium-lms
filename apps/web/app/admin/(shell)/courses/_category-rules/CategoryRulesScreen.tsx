'use client';

import {
  Breadcrumbs,
  Button,
  ConfirmDialog,
  Notice,
  PageHeader,
  RowList,
} from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { PageStack, ShellLink } from '../../../_ui/parts';
import { assignedProblem } from '../_assigned/assign-copy';
import * as S from '../_assigned/styles';
import { COURSES_TITLE } from '../_copy/courses';
import { ChangeMessage, SectionProblem } from '../_course/section-parts';
import { COURSES_PATH } from '../_list/list-state';
import { AssignCategoryDialog } from './AssignCategoryDialog';
import { assignedText, CATEGORY_COPY as C, removeName, removeTitle } from './copy';
import type { CategoryRulesView } from './load';
import type { CategoryRow } from './model';
import { useRemoveCategory, type RemoveCategory } from './useRemoveCategory';

const TRAIL = [{ label: COURSES_TITLE, href: COURSES_PATH }, { label: C.title }];

interface RowsProps {
  rows: readonly CategoryRow[];
  more: boolean;
  onRemove: (row: CategoryRow) => void;
}

function Rows({ rows, more, onRemove }: RowsProps): JSX.Element {
  if (rows.length === 0) {
    return <S.Text>{C.empty}</S.Text>;
  }
  return (
    <S.List>
      <RowList
        aria-label={C.list}
        items={rows.map((row) => ({
          key: row.id,
          title: row.category,
          caption: row.caption,
          badge: (
            <Button
              size="sm"
              variant="tertiary"
              aria-label={removeName(row.category, row.name)}
              onClick={() => onRemove(row)}
            >
              {C.remove}
            </Button>
          ),
        }))}
      />
      {more ? <S.Text>{C.more}</S.Text> : null}
    </S.List>
  );
}

const Question = ({ asking, busy, ask, remove }: RemoveCategory): JSX.Element | null =>
  asking === null ? null : (
    <ConfirmDialog
      open
      tone="danger"
      title={removeTitle(asking.category, asking.name)}
      message={C.removeBody}
      confirmLabel={C.remove}
      loading={busy}
      onClose={() => ask(null)}
      onConfirm={() => void remove()}
    />
  );

export interface CategoryRulesScreenProps {
  view: CategoryRulesView;
  categories: readonly string[];
  /** The category the person came to assign. */
  opened?: string;
}

/** Which categories are given as a whole, to whom, and the way to give another one. */
export function CategoryRulesScreen(props: CategoryRulesScreenProps): JSX.Element {
  const { view, categories, opened } = props;
  const [assigning, setAssigning] = useState(opened !== undefined);
  const removing = useRemoveCategory();
  const none = categories.length === 0;
  return (
    <PageStack>
      <PageHeader
        breadcrumbs={<Breadcrumbs items={TRAIL} linkComponent={ShellLink} />}
        title={C.title}
        description={C.intro}
        actions={none ? undefined : <Button onClick={() => setAssigning(true)}>{C.assign}</Button>}
      />
      <ChangeMessage message={removing.message} />
      {none ? <Notice tone="info">{C.noCategories}</Notice> : null}
      {view.kind === 'problem' ? (
        <SectionProblem text={assignedProblem(view.problem)} />
      ) : (
        <S.Section>
          <Rows rows={view.rows} more={view.more} onRemove={removing.ask} />
        </S.Section>
      )}
      {assigning ? (
        <AssignCategoryDialog
          categories={categories}
          opened={opened}
          onClose={() => setAssigning(false)}
          onSaved={(category, who, created) => {
            setAssigning(false);
            removing.say({ ok: true, text: assignedText(category, who, created) });
          }}
        />
      ) : null}
      <Question {...removing} />
    </PageStack>
  );
}
