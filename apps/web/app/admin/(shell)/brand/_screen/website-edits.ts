import type { BrandLook } from '@open-lms/contracts';
import { withSecond } from './palettes';
import { usableSecond } from './site-choice';
import type { BrandDraft } from './use-brand';

export type Turns = Record<'icon' | 'logo' | keyof BrandLook, number> & {
  main?: string;
  started?: boolean;
  colors?: Partial<BrandLook>;
  pictures?: Partial<Record<'logo' | 'icon', boolean>>;
};

export const newTurns = (): Turns => ({ logo: 0, icon: 0, mainColor: 0, accentColor: 0 });

/** A setup draft can already have choices from a reload or a previous visit to the step. */
function keepDraft(draft: BrandDraft, edits: Turns) {
  const { look, pictures } = draft.unsaved;
  if (look && !edits.mainColor) {
    edits.mainColor++;
    edits.accentColor++;
  }
  if (pictures.logo || draft.reading.includes('logo')) {
    edits.logo++;
  }
  if (pictures.icon) {
    edits.icon++;
  }
}

export function startLookup(draft: BrandDraft, edits: Turns, setup: boolean) {
  if (setup) {
    if (!edits.started) {
      keepDraft(draft, edits);
      edits.started = true;
    }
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

function manualColors(
  draft: BrandDraft,
  edits: React.RefObject<Turns>,
): Pick<BrandDraft, 'setLook' | 'setColor'> {
  function main(color: string) {
    edits.current.mainColor++;
    edits.current.main = color;
    delete edits.current.colors?.mainColor;
  }
  function setColor(mainColor: string) {
    main(mainColor);
    const second = edits.current.colors?.accentColor;
    if (second && usableSecond(mainColor, second)) {
      draft.setLook(withSecond(mainColor, second), { mainColor });
    } else {
      draft.setColor(mainColor);
    }
  }
  return {
    setColor,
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
      manual(kind);
      return draft.pick(kind, file);
    },
    remove(kind) {
      manual(kind);
      draft.remove(kind);
    },
    undo() {
      clear();
      edits.current = newTurns();
      draft.undo();
    },
  };
}
