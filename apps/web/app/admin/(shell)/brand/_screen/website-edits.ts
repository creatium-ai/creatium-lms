import type { BrandLook } from '@open-lms/contracts';
import type { BrandDraft } from './use-brand';

export type Turns = Record<'icon' | 'logo' | keyof BrandLook, number> & {
  main?: string;
  started?: boolean;
};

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
  }
  return {
    setColor(mainColor) {
      main(mainColor);
      draft.setColor(mainColor);
    },
    setLook(look, colors) {
      if (!colors || colors.mainColor !== undefined) {
        main(look.mainColor);
      }
      if (!colors || colors.accentColor !== undefined) {
        edits.current.accentColor++;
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
      edits.current = { logo: 0, icon: 0, mainColor: 0, accentColor: 0 };
      draft.undo();
    },
  };
}
