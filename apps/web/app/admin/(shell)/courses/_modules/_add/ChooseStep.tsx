'use client';

import type { JSX } from 'react';
import * as Card from '../../_library/pick/styles';
import { Thumbnail } from '../../_library/pick/Thumbnail';
import { KindIcon } from '../../_outline/KindIcon';
import { useTakesPackages } from '../../_package/PackagesStatus';
import { AddonIcon } from '../../_addons/AddonIcon';
import { useLessonAddons, type LessonAddon } from '../../_addons/LessonAddons';
import { ADDON, ROW, TILE } from './add-copy';
import * as S from './add-styles';
import { Chooser, MoreChoices } from './choose-styles';
import { addonChoice, type Choice, type Tiled } from './choices';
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
  lesson('poll'),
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
  { choice: 'assignment', name: TILE.assignment.name },
  { choice: 'course', name: ROW.course },
];

/** Each add-on is a kind of its own, after ours. */
const ofAddon = (addon: LessonAddon): Option => ({
  choice: addonChoice(addon.toolId),
  name: addon.name,
  format: ADDON.by(addon.maker),
  icon: <AddonIcon addon={addon} size={32} />,
});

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
  const ours = OPTIONS.filter(({ choice }) => takesPackages || choice !== 'package');
  const addons = useLessonAddons().filter(({ isStopped }) => !isStopped);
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
        {[...ours, ...addons.map(ofAddon)].map((option) => (
          <CardButton key={option.choice} {...props} option={option} />
        ))}
      </Card.Items>
    </Chooser>
  );
}
