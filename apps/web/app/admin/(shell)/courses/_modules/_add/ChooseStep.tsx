'use client';

import { ChevronRightIcon } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { Group, GroupTitle, Tiles } from '../../_library/add-styles';
import { KindIcon } from '../../_outline/KindIcon';
import { useTakesPackages } from '../../_package/PackagesStatus';
import { ADD_COPY as C, ROW, TILE } from './add-copy';
import * as S from './add-styles';
import { TO_PRACTICE, TO_READ, type Choice, type Tiled } from './choices';
import { AddIcon } from './icons';

export interface ChooseStepProps {
  onChoose: (choice: Choice) => void;
  /** Why nothing more fits, or null. A page is made at once, so it needs the room now. */
  limit: string | null;
}

interface KindsProps extends ChooseStepProps {
  title: string;
  kinds: readonly Tiled[];
  tone?: 'gold';
}

/** The icon a kind of lesson has in the outline too. */
export const LessonIcon = ({ kind }: { kind: Tiled }): JSX.Element => (
  <KindIcon kind={kind === 'package' ? 'scorm' : kind} />
);

function Kinds({ title, kinds, tone, limit, onChoose }: KindsProps): JSX.Element {
  return (
    <Group>
      <GroupTitle>{title}</GroupTitle>
      <Tiles data-across={kinds.length}>
        {kinds.map((kind) => (
          <li key={kind}>
            <S.Tile
              type="button"
              data-choice={kind}
              disabled={kind === 'page' && limit !== null}
              onClick={() => onChoose(kind)}
            >
              <S.Round data-tone={tone}>
                <LessonIcon kind={kind} />
              </S.Round>
              <b>{TILE[kind].name}</b>
              <S.Format>{TILE[kind].format}</S.Format>
            </S.Tile>
          </li>
        ))}
      </Tiles>
    </Group>
  );
}

type Rowed = keyof typeof ROW;

const ROWS: readonly { choice: Rowed; icon: JSX.Element }[] = [
  { choice: 'tool', icon: <KindIcon kind="lti" /> },
  { choice: 'library', icon: <AddIcon name="library" /> },
];

/** The first step: every kind of lesson by its name, and the library for what is there already. */
export function ChooseStep(props: ChooseStepProps): JSX.Element {
  const takesPackages = useTakesPackages();
  const toRead = takesPackages ? TO_READ : TO_READ.filter((kind) => kind !== 'package');
  return (
    <S.Groups>
      {props.limit ? <S.Note>{props.limit}</S.Note> : null}
      <Kinds {...props} title={C.read} kinds={toRead} />
      <Kinds {...props} title={C.practice} kinds={TO_PRACTICE} tone="gold" />
      <S.Rows>
        {ROWS.map(({ choice, icon }) => (
          <S.Wide
            key={choice}
            type="button"
            data-choice={choice}
            onClick={() => props.onChoose(choice)}
          >
            <S.Round>{icon}</S.Round>
            <b>{ROW[choice]}</b>
            <ChevronRightIcon size={18} />
          </S.Wide>
        ))}
      </S.Rows>
    </S.Groups>
  );
}
