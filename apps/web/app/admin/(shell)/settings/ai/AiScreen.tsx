'use client';

import type { CoursePictureSettings, LessonExplanations } from '@open-lms/contracts';
import type { JSX } from 'react';
import { SettingsPageTop, SettingsStack } from '../../../_ui/settings';
import { ExplanationsCard } from './_explanations/ExplanationsCard';
import { PicturesCard } from './_pictures/PicturesCard';
import * as C from './_provider/copy';
import { ProviderSection, type AiProviderView } from './_provider/ProviderSection';

/** Whose AI the install uses. What a coach or roleplay may read is decided on its course's page. */
export function AiScreen({
  provider,
  pictures = null,
  explanations = null,
}: {
  provider: AiProviderView;
  /** Null or left out when it could not be read. */
  pictures?: CoursePictureSettings | null;
  explanations?: LessonExplanations | null;
}): JSX.Element {
  const isReady = provider?.status === 'ready';
  return (
    <SettingsStack>
      <SettingsPageTop entry={{ key: 'ai', label: C.TITLE }} fact={C.FACT} />
      <ProviderSection view={provider} />
      {explanations && isReady ? (
        <ExplanationsCard key={String(explanations.available)} settings={explanations} />
      ) : null}
      {pictures && isReady ? <PicturesCard settings={pictures} /> : null}
    </SettingsStack>
  );
}
