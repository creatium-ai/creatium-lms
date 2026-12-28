import type { LearnerThemeId } from '@open-lms/contracts';
import { atlas } from './atlas';
import { paper } from './paper';
import { studio } from './studio';
import type { LearnerTheme } from './types';

/** Every learner theme, by the id an organization keeps. The type check asks for each one. */
const BY_ID: Readonly<Record<LearnerThemeId, LearnerTheme>> = { atlas, paper, studio };

/** The first one is the default. To add one, see docs/learner-themes.md. */
export const THEMES: readonly LearnerTheme[] = Object.values(BY_ID);

/** The theme with this id. An unknown or missing id gets the default, so removing one is safe. */
export const themeFrom = (id: string | null | undefined): LearnerTheme =>
  THEMES.find((theme) => theme.id === id) ?? atlas;

/** The theme of an organization that has not picked one: what the install says, else the default. */
export const installTheme = (): LearnerTheme => themeFrom(process.env.LEARNER_THEME?.trim());
