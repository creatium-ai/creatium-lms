import type { NameDraft } from './useName';
import type { SetupChoice } from './useSetupBrand';

/** What saving was tried of and failed, in the order it is named. */
export const allNotSaved = (
  name: NameDraft | null,
  brand: readonly SetupChoice[] = [],
): readonly ('name' | SetupChoice)[] => [...(name?.notSaved ? (['name'] as const) : []), ...brand];
