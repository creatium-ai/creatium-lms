import type { BrandLook } from '@open-lms/contracts';
import { lookFor } from './brand-parts';
import { withSecond } from './palettes';
import { usableSecond } from './site-choice';
import type { BrandDraft } from './use-brand';

export type Turns = Record<'icon' | 'logo' | keyof BrandLook, number> & {
  main?: string;
  colors?: Partial<BrandLook>;
  pictures?: Partial<Record<'logo' | 'icon', boolean>>;
};

export const newTurns = (): Turns => ({ logo: 0, icon: 0, mainColor: 0, accentColor: 0 });

export function startLookup(draft: BrandDraft, edits: Turns, setup: boolean) {
  if (setup) {
    // Only replace previous website suggestions. Any manual pick takes precedence.
    return { logo: 0, icon: 0 };
  }
  if (!draft.unsaved.look) {
    edits.mainColor = 0;
    edits.accentColor = draft.explicitGold ? 1 : 0;
    delete edits.main;
  }
  return { logo: edits.logo, icon: edits.icon };
}

export function manualLook(main: string, draft: BrandDraft, edits: Turns) {
  const second = edits.colors?.accentColor;
  return second && usableSecond(main, second)
    ? withSecond(main, second)
    : lookFor(main, draft.getLiveLook());
}

/** What puts the colors back also forgets that they were picked by hand. */
function keepColors(draft: BrandDraft, edits: React.RefObject<Turns>) {
  const { mainColor, accentColor, main, colors } = edits.current;
  const suggested = colors && { ...colors };
  const putBack = draft.keepColors();
  return (fields: readonly (keyof BrandLook)[]) => {
    // A website can have suggested others during the visit.
    const newer = edits.current.colors;
    const latest = newer === colors ? suggested : newer;
    Object.assign(edits.current, { mainColor, accentColor, main, colors: latest });
    putBack(fields);
  };
}

function manualColors(
  draft: BrandDraft,
  edits: React.RefObject<Turns>,
): Pick<BrandDraft, 'setLook' | 'setColor' | 'keepColors'> {
  function main(color: string) {
    edits.current.mainColor++;
    edits.current.main = color;
    delete edits.current.colors?.mainColor;
  }
  function setColor(mainColor: string) {
    main(mainColor);
    draft.setLook(manualLook(mainColor, draft, edits.current), { mainColor });
  }
  return {
    setColor,
    keepColors: () => keepColors(draft, edits),
    setLook(look, colors) {
      const picked = colors ?? look;
      if (picked.mainColor !== undefined) {
        if (picked.accentColor === undefined && edits.current.colors?.accentColor) {
          return setColor(look.mainColor);
        }
        main(look.mainColor);
      }
      if (picked.accentColor !== undefined) {
        edits.current.accentColor++;
        delete edits.current.colors?.accentColor;
      }
      draft.setLook(look, colors);
    },
  };
}

export function manualDraft(
  draft: BrandDraft,
  edits: React.RefObject<Turns>,
  clear: () => void,
  forget: (kind: 'logo' | 'icon') => void,
): BrandDraft {
  function manual(kind: string) {
    if (kind === 'logo' || kind === 'icon') {
      edits.current[kind]++;
      delete edits.current.pictures?.[kind];
      forget(kind);
    }
  }
  return {
    ...draft,
    ...manualColors(draft, edits),
    pick(kind, file) {
      return draft.pick(kind, file, () => manual(kind));
    },
    remove(kind) {
      manual(kind);
      draft.remove(kind);
    },
    discardPicture(kind) {
      manual(kind);
      draft.discardPicture(kind);
    },
    undo() {
      clear();
      edits.current = newTurns();
      draft.undo();
    },
  };
}
