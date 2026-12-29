'use client';

import { Dialog } from '@open-lms/maker-ui';
import { useRouter } from 'next/navigation';
import { AddTool } from './AddTool';
import { useState, useId, type JSX, type RefObject } from 'react';
import { KindIcon } from '../_outline/KindIcon';
import { newFilePath } from '../_own/paths';
import { useTakesPackages } from '../_package/PackagesStatus';
import { TOOL_COURSE_PATH } from '../_tool/paths';
import { WideTile, WriteTile } from '../_write/WriteTile';
import * as S from './add-styles';
import { ADD_COPY as C, KIND_CHOICES, type FormKind } from './copy';

type Icon = Parameters<typeof KindIcon>[0]['kind'];

/** What cannot be added by its link alone, on a page of its own. */
const OWN_PAGES: readonly { id: 'tool' | 'video' | 'package'; icon: Icon; href: string }[] = [
  { id: 'tool', icon: 'lti', href: TOOL_COURSE_PATH },
  { id: 'video', icon: 'video', href: newFilePath('video') },
  { id: 'package', icon: 'scorm', href: newFilePath('package') },
];

interface TileProps {
  icon: Icon;
  label: string;
  onClick: () => void;
}

const Tile = ({ icon, label, onClick }: TileProps): JSX.Element => (
  <li>
    <S.Tile type="button" onClick={onClick}>
      <S.Round>
        <KindIcon kind={icon} />
      </S.Round>
      {label}
    </S.Tile>
  </li>
);

/** What is made or uploaded in this window. */
const Here = ({ onWrite, onFile }: { onWrite: () => void; onFile: () => void }): JSX.Element => (
  <S.Group>
    <S.Pair>
      <WriteTile onClick={onWrite} />
      <WideTile type="button" onClick={onFile}>
        <S.Round>
          <KindIcon kind="file" />
        </S.Round>
        <span>
          {C.file}
          <S.Note as="span">{C.fileNote}</S.Note>
        </span>
      </WideTile>
    </S.Pair>
  </S.Group>
);

export interface AddChooserProps {
  onKind: (kind: FormKind) => void;
  onWrite: () => void;
  onClose: () => void;
  returnFocus: RefObject<HTMLElement | null>;
}

/** Asks what to add: an item by its link, or something that is assigned on its own for now. */
export function AddChooser(props: AddChooserProps): JSX.Element {
  const { onKind, onWrite, onClose, returnFocus } = props;
  const router = useRouter();
  const takesPackages = useTakesPackages();
  const pages = OWN_PAGES.filter(({ id }) => id !== 'package' || takesPackages);
  const [byLink, alone, note] = [useId(), useId(), useId()];
  const [tool, setTool] = useState(false);
  if (tool) {
    return <AddTool onClose={onClose} returnFocus={returnFocus} />;
  }
  return (
    <Dialog open size="lg" title={C.title} onClose={onClose} returnFocus={returnFocus}>
      <Here onWrite={onWrite} onFile={() => onKind('file')} />
      <S.Group>
        <S.GroupTitle id={byLink}>{C.byLink}</S.GroupTitle>
        <S.Tiles aria-labelledby={byLink}>
          <Tile icon="lti" label="Outside tool" onClick={() => setTool(true)} />
          {KIND_CHOICES.map(({ value, label }) => (
            <Tile key={value} icon={value} label={label} onClick={() => onKind(value)} />
          ))}
        </S.Tiles>
      </S.Group>
      <S.Group>
        <S.GroupTitle id={alone}>{C.alone}</S.GroupTitle>
        <S.Tiles aria-labelledby={alone} aria-describedby={note} data-across={pages.length}>
          {pages.map(({ id, icon, href }) => (
            <Tile key={id} icon={icon} label={C[id]} onClick={() => router.push(href)} />
          ))}
        </S.Tiles>
        <S.Note id={note}>{C.aloneNote}</S.Note>
      </S.Group>
    </Dialog>
  );
}
