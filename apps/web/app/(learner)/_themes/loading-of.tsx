import 'server-only';
import { currentTheme } from './current';
import { SameTheme } from './same-theme';
import type { LoadingScreen } from './types';

/** Declares the `loading.tsx` of a page: the chosen theme's shape of that screen. */
export const loadingOf = (screen: LoadingScreen) =>
  async function LearnerLoading() {
    const { id, Loading } = await currentTheme();
    return (
      <SameTheme id={id}>
        <Loading screen={screen} hasCoach />
      </SameTheme>
    );
  };
