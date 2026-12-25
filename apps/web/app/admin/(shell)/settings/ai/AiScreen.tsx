'use client';

import type { CoursePictureSettings } from '@open-lms/contracts';
import type { JSX } from 'react';
import { SettingsPageTop, SettingsStack } from '../../../_ui/settings';
import { PicturesCard } from './_pictures/PicturesCard';
import * as C from './_provider/copy';
import { ProviderSection, type AiProviderView } from './_provider/ProviderSection';

/** Whose AI the install uses. What a coach or roleplay may read is decided on its course's page. */
export function AiScreen({
  provider,
  pictures = null,
}: {
  provider: AiProviderView;
  /** Null or left out when it could not be read. */
  pictures?: CoursePictureSettings | null;
}): JSX.Element {
  return (
    <SettingsStack>
      <SettingsPageTop entry={{ key: 'ai', label: C.TITLE }} fact={C.FACT} />
      <ProviderSection view={provider} />
      {pictures && provider?.status === 'ready' ? <PicturesCard settings={pictures} /> : null}
    </SettingsStack>
  );
}
