'use client';

import { PageHeader } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { AiCoachView } from '../../../../../_api/ai-coach';
import { PageStack } from '../../../../_ui/parts';
import { SettingsTabs } from '../../../../_ui/settings';
import type { ShellEntry } from '../../../../_ui/shell-model';
import { Outcome } from '../../../brand/_screen/Outcome';
import { AiCoachFields, type InstallCoach } from './AiCoachFields';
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
  return (
    <PageStack>
      <PageHeader
        title={entry.label}
        description={entry.summary}
        tabs={<SettingsTabs current={entry.key} />}
      />
      <S.Below>
        <Outcome message={coach.message} />
        <AiCoachFields coach={coach} install={install} />
      </S.Below>
    </PageStack>
  );
}
