'use client';

import { Button, PlusIcon } from '@open-lms/maker-ui';
import type { JSX, ReactNode } from 'react';
import { VisuallyHidden } from '../../../_ui/parts';
import { useIsClient } from '../../../../_ui/useIsClient';
import type { Choice } from './_add/choices';
import { dialogFor } from './Asked';
import { canAddModule, isCourseFull, type Change } from './changes';
import type { Draft } from './draft';
import { markOf } from './drop';
import { EDITOR_COPY as C, LIMIT_COPY } from './editor-copy';
import * as S from './editor-styles';
import { ModuleRow } from './ModuleRow';
import { useDrag } from './useDrag';
import { useEditor, type Editor } from './useEditor';
import { coursePartsOf, PartsContext } from './parts';
import type { PackageHost } from './usePackageItem';

export interface ModulesEditorProps {
  /** Of the stored course. Left out while there is none yet. */
  courseId?: string;
  draft: Draft;
  /** The modules as they are stored. */
  stored?: Draft;
  apply: (change: Change) => void;
  /** What the page does so that a package can go into a module. */
  packages: PackageHost;
  busy: boolean;
  /** Stands in for the list and asks for the first lesson, while there is none. */
  first?: (add: (as: Choice) => void, busy: boolean) => ReactNode;
}

interface FootProps {
  draft: Draft;
  busy: boolean;
  onAdd: () => void;
}

/** "New module", or why there can be no more. */
function Foot({ draft, busy, onAdd }: FootProps): JSX.Element {
  const canAdd = canAddModule(draft);
  return (
    <S.Foot>
      <Button
        variant="tertiary"
        startIcon={<PlusIcon />}
        disabled={busy || !canAdd}
        onClick={onAdd}
      >
        {C.newModule}
      </Button>
      {canAdd ? null : <S.Soft>{LIMIT_COPY.modules}</S.Soft>}
      {isCourseFull(draft) ? <S.Soft>{LIMIT_COPY.course}</S.Soft> : null}
    </S.Foot>
  );
}

type ListProps = Pick<ModulesEditorProps, 'draft' | 'busy'> & { editor: Editor };

function List({ draft, editor, busy }: ListProps): JSX.Element {
  const { drag, start } = useDrag(editor.list, editor.drop);
  const shared = {
    editor,
    drag,
    mark: drag ? markOf(draft, drag) : null,
    start: busy ? () => undefined : start,
    hasOthers: draft.length > 1,
    isCourseFull: isCourseFull(draft),
    busy,
  };
  return (
    <>
      <S.Modules ref={editor.list} data-dragging={drag ? true : undefined}>
        {draft.map((module, index) => (
          <ModuleRow
            key={module.key}
            module={module}
            place={index + 1}
            count={draft.length}
            {...shared}
          />
        ))}
      </S.Modules>
      <Foot draft={draft} busy={busy} onAdd={editor.addModule} />
    </>
  );
}

/** The modules of a course and the items in them, to add, name, move and remove. */
export function ModulesEditor(props: ModulesEditorProps): JSX.Element {
  const { courseId, draft, stored, apply, packages, first } = props;
  // Before the page runs, a press is heard by nobody.
  const isReady = useIsClient();
  const busy = props.busy || !isReady;
  const editor = useEditor(draft, apply);
  // A stale request whose item has gone must never leave the editor inert.
  const dialog = dialogFor({ courseId, draft, stored, editor, packages });
  const moduleKey = draft[0]?.key ?? '';
  // A page is written on a screen of its own, with nothing to ask before it.
  const start = (as: Choice) =>
    as === 'page' ? editor.write(moduleKey) : editor.ask({ kind: 'add', moduleKey, as });
  return (
    <PartsContext.Provider value={coursePartsOf(draft, editor.asking)}>
      <S.Editor aria-label={C.editor} inert={dialog !== null}>
        {first ? (
          <div data-menu={moduleKey}>{first(start, busy)}</div>
        ) : (
          <List {...{ draft, editor, busy }} />
        )}
      </S.Editor>
      <VisuallyHidden role="status">{editor.said}</VisuallyHidden>
      {dialog}
    </PartsContext.Provider>
  );
}
