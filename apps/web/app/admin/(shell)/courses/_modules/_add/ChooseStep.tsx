'use client';

import type { JSX } from 'react';
import * as Card from '../../_library/pick/styles';
import { Thumbnail } from '../../_library/pick/Thumbnail';
import { KindIcon } from '../../_outline/KindIcon';
import { useTakesPackages } from '../../_package/PackagesStatus';
import { ROW, TILE } from './add-copy';
import * as S from './add-styles';
import { Chooser, MoreChoices } from './choose-styles';
import type { Choice, Tiled } from './choices';
import { AddIcon } from './icons';

export interface ChooseStepProps {
  onChoose: (choice: Choice) => void;
  limit: string | null;
}

export const LessonIcon = ({ kind }: { kind: Tiled }): JSX.Element => (
  <KindIcon kind={kind === 'package' ? 'scorm' : kind} />
);

interface Option {
  choice: Choice;
  name: string;
  format: string;
  icon: JSX.Element;
}

const lesson = (choice: Tiled): Option => ({
  choice,
  ...TILE[choice],
  icon: <LessonIcon kind={choice} />,
});

const OPTIONS: readonly Option[] = [
  lesson('page'),
  lesson('video'),
  lesson('file'),
  lesson('package'),
  { choice: 'tool', name: ROW.tool, format: 'Connected service', icon: <KindIcon kind="lti" /> },
  lesson('coach'),
  lesson('roleplay'),
  { choice: 'library', name: ROW.library, format: 'Use again', icon: <AddIcon name="library" /> },
];

// The first three go in by their link, so the field above takes them too.
const SECONDARY: readonly { choice: Choice; name: string }[] = [
  { choice: 'link', name: TILE.link.name },
  { choice: 'assessment', name: TILE.assessment.name },
  { choice: 'simulation', name: TILE.simulation.name },
  { choice: 'session', name: TILE.session.name },
  { choice: 'questions', name: TILE.questions.name },
  { choice: 'collection', name: TILE.collection.name },
  { choice: 'course', name: ROW.course },
];

function CardButton({
  option,
  limit,
  onChoose,
}: { option: Option } & ChooseStepProps): JSX.Element {
  const { choice, icon, name, format } = option;
  return (
    <li>
      <Card.Tile
        type="button"
        data-choice={choice}
        disabled={choice === 'page' && limit !== null}
        onClick={() => onChoose(choice)}
      >
        <Thumbnail icon={icon} />
        <Card.Words>
          <Card.Name>{name}</Card.Name>
          <Card.Quiet>{format}</Card.Quiet>
        </Card.Words>
      </Card.Tile>
    </li>
  );
}

/** The same cards and breakpoints as the library, with an icon for each way to add. */
export function ChooseStep(props: ChooseStepProps): JSX.Element {
  const takesPackages = useTakesPackages();
  return (
    <Chooser>
      {props.limit ? <S.Note>{props.limit}</S.Note> : null}
      <MoreChoices>
        <span>Or choose what to add</span>
        {SECONDARY.map(({ choice, name }) => (
          <S.TextButton
            key={choice}
            type="button"
            data-choice={choice}
            onClick={() => props.onChoose(choice)}
          >
            {name}
          </S.TextButton>
        ))}
      </MoreChoices>
      <Card.Items>
        {OPTIONS.filter(({ choice }) => takesPackages || choice !== 'package').map((option) => (
          <CardButton key={option.choice} {...props} option={option} />
        ))}
      </Card.Items>
    </Chooser>
  );
}
