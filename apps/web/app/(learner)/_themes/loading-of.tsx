import 'server-only';
import type { LearnerThemeId } from '@open-lms/contracts';
import { themeFrom } from './index';
import { InFrameTheme } from './same-theme';
import type { LoadingScreen } from './types';

/**
 * Declares the `loading.tsx` of a page: that screen's shape in the theme of the frame. It asks the
 * API for nothing. Waiting for an answer here would leave a slow connection with no sign at all.
 */
export const loadingOf = (screen: LoadingScreen) =>
  function LearnerLoading() {
    const draw = (id: LearnerThemeId) => {
      const { Loading } = themeFrom(id);
      return <Loading screen={screen} hasCoach />;
    };
    const drawings = { paper: draw('paper'), studio: draw('studio'), atlas: draw('atlas') };
    return <InFrameTheme drawings={drawings} />;
  };
