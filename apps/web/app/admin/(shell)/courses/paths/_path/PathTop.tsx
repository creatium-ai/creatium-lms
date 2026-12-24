'use client';

import type { LearningPath } from '@open-lms/contracts';
import { Button, Menu, type MenuEntry } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import { useState, type JSX, type ReactNode } from 'react';
import { AssignPath } from '../_assigned/AssignPath';
import { assignedText } from '../_assigned/copy';
import { ChangeMessage, type SectionMessage } from '../../_course/section-parts';
import { PathDialog } from '../_form/PathDialog';
import { DeletePath } from './DeletePath';
import { PathDetails } from './PathDetails';
import { PATH_COPY as C } from './path-copy';
import * as S from './styles';

export interface PathTopProps {
  /** The way back. */
  children: ReactNode;
  path: LearningPath;
  /** Whether somebody has the path: then it cannot be deleted. Null when that is not known. */
  isGiven: boolean | null;
  /** Whether this person can take the path from people themselves. */
  canAssign: boolean;
  /** Whether they can give it to people: not before it has a course. */
  canGive?: boolean;
}

type Open = 'edit' | 'delete' | 'assign';

const entriesOf = (isGiven: boolean, onDelete: () => void): MenuEntry[] => [
  {
    id: 'delete',
    label: C.deletePath,
    danger: true,
    disabled: isGiven,
    hint: isGiven ? C.deleteGiven : undefined,
    onSelect: onDelete,
  },
];

interface AssignProps {
  pathId: string;
  onDone: (text: string) => void;
  onClose: () => void;
}

const Assign = ({ pathId, onDone, onClose }: AssignProps): JSX.Element => (
  <AssignPath
    pathId={pathId}
    onAssigned={(name, created) => onDone(assignedText(name, created))}
    onClose={onClose}
  />
);

/** The page's top: the way back, then the path and what is done with the path itself. */
export function PathTop(props: PathTopProps): JSX.Element {
  const { children, path, isGiven, canAssign, canGive = false } = props;
  const router = useRouter();
  const [open, setOpen] = useState<Open | null>(null);
  const [message, setMessage] = useState<SectionMessage | null>(null);
  const close = () => setOpen(null);
  const given = (text: string) => {
    close();
    setMessage({ ok: true, text });
  };
  const saved = () => {
    close();
    router.refresh();
  };
  const draft = { id: path.id, title: path.title, description: path.description ?? '' };
  return (
    <>
      {children}
      <PathDetails path={path} isGiven={isGiven}>
        {canGive ? <Button onClick={() => setOpen('assign')}>{C.assignPath}</Button> : null}
        <Button variant="secondary" onClick={() => setOpen('edit')}>
          {C.editDetails}
        </Button>
        <Menu label={C.pathActions} items={entriesOf(isGiven === true, () => setOpen('delete'))} />
      </PathDetails>
      <S.Came>
        <ChangeMessage message={message} />
      </S.Came>
      {open === 'edit' ? <PathDialog path={draft} onSaved={saved} onClose={close} /> : null}
      {open === 'assign' ? <Assign pathId={path.id} onDone={given} onClose={close} /> : null}
      <DeletePath
        path={path}
        canAssign={canAssign}
        open={open === 'delete'}
        onClose={close}
        onProblem={(text) => setMessage(text === null ? null : { ok: false, text })}
      />
    </>
  );
}
