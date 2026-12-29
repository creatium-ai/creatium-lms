import { BrandLook } from '@open-lms/contracts';
import { z } from 'zod';
import type { Unsaved } from '../(shell)/brand/_screen/use-brand';
import { newTurns, type Turns } from '../(shell)/brand/_screen/website-edits';

const Manual = z.object({
  logo: z.boolean(),
  mainColor: z.boolean(),
});

export const Sources = z.object({
  saved: Manual,
  manual: Manual.extend({ icon: z.boolean(), accentColor: z.boolean() }),
  colors: BrandLook.partial().optional(),
});

type Sources = z.infer<typeof Sources>;
type Saved = Sources['saved'];

export const savedPicks = ({ logo, mainColor }: Turns): Saved => ({
  logo: !!logo,
  mainColor: !!mainColor,
});

export function sourcesOf(edits: Turns, saved: Saved): Sources {
  return {
    saved,
    manual: { ...savedPicks(edits), icon: !!edits.icon, accentColor: !!edits.accentColor },
    colors: edits.colors,
  };
}

export function fromSaved(saved: Saved): Turns {
  return { ...newTurns(), logo: Number(saved.logo), mainColor: Number(saved.mainColor) };
}

/** Older drafts have no source information. Protect every choice in them. */
export function fromDraft({ look, pictures }: Unsaved, sources?: Sources): Turns {
  const manual = sources?.manual ?? {
    mainColor: !!look,
    accentColor: !!look,
    logo: !!pictures.logo,
    icon: !!pictures.icon,
  };
  return {
    ...fromSaved(manual),
    icon: Number(manual.icon),
    accentColor: Number(manual.accentColor),
    colors: sources?.colors,
    pictures: {
      logo: !!pictures.logo && !manual.logo,
      icon: !!pictures.icon && !manual.icon,
    },
  };
}
