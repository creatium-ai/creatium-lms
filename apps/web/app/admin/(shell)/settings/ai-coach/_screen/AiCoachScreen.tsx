'use client';

import { useRef, type JSX } from 'react';
import type { AiCoachView } from '../../../../../_api/ai-coach';
import { SettingsPageTop, SettingsStack } from '../../../../_ui/settings';
import type { ShellEntry } from '../../../../_ui/shell-model';
import { Outcome } from '../../../brand/_screen/Outcome';
import { AiCoachFields, type InstallCoach } from './AiCoachFields';
import { PictureThereNow } from './PictureThereNow';
import * as S from './styles';
import { useAiCoach } from './use-ai-coach';

export interface AiCoachScreenProps {
  entry: ShellEntry;
  current: AiCoachView;
  install: InstallCoach;
}

/** The coach on every learner screen: whether it is there, its name, link and picture. */
export function AiCoachScreen({ entry, current, install }: AiCoachScreenProps): JSX.Element {
  const coach = useAiCoach(current);
  const outcome = useRef<HTMLDivElement>(null);
  return (
    <SettingsStack>
      <SettingsPageTop entry={entry} />
      <S.Below>
        <Outcome message={coach.message} place={outcome} />
        <PictureThereNow coach={coach} onAnswer={() => outcome.current?.focus()} />
        <AiCoachFields coach={coach} install={install} />
      </S.Below>
    </SettingsStack>
  );
}
