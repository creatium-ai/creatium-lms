import { BrandLook, PictureBody, type LearnerThemeId } from '@open-lms/contracts';
import { useMemo, useRef, useState } from 'react';
import { z } from 'zod';
import type { BrandView } from '../../_api/brand';
import { useBrand, type BrandDraft, type Unsaved } from '../(shell)/brand/_screen/use-brand';
import { newTurns, type Turns } from '../(shell)/brand/_screen/website-edits';
import { useKeptDraft } from './useKeptDraft';

/** The pictures setup asks for. */
const PICTURES = ['logo', 'icon', 'background'] as const;
export type SetupPicture = (typeof PICTURES)[number];
export type SetupChoice = SetupPicture | 'look';

/** What to leave out when the tab has no room for everything, the least first. */
const LEFT_OUT: readonly (readonly SetupPicture[])[] = [
  [],
  ['background'],
  ['icon'],
  ['logo'],
  ['background', 'icon'],
  ['background', 'logo'],
  ['logo', 'icon'],
  PICTURES,
];

const Picture = PictureBody.optional();
const Shape = z.object({
  owner: z.string(),
  look: BrandLook.nullable(),
  pictures: z.object({
    logo: Picture,
    background: Picture,
    icon: Picture,
    iconVersion: z.string().optional(),
  }),
  lost: z.array(z.enum(PICTURES)).readonly(),
  tried: z.boolean(),
});

const draftsOf = ({ look, pictures }: Unsaved, lost: readonly SetupPicture[], tried: boolean) =>
  LEFT_OUT.filter((out) => out.every((kind) => pictures[kind])).map((out) => {
    const kept = (kind: SetupPicture) =>
      out.includes(kind) ? undefined : (pictures[kind] ?? undefined);
    const icon = kept('icon');
    return {
      look,
      pictures: {
        logo: kept('logo'),
        background: kept('background'),
        icon,
        iconVersion: icon && pictures.iconVersion,
      },
      lost: PICTURES.filter((kind) => (pictures[kind] ? out : lost).includes(kind)),
      tried,
    };
  });

/** In the order they are named. */
const choicesIn = ({ look, pictures }: Unsaved): readonly SetupChoice[] =>
  (['logo', 'icon', 'look', 'background'] as const).filter((choice) =>
    choice === 'look' ? look : pictures[choice],
  );

export interface SetupBrand extends BrandDraft {
  /** The wizard stays mounted when the brand step closes. */
  websiteEdits: React.RefObject<Turns>;
  /** What saving was tried of and failed. Skip keeps it, so it can still be saved at the end. */
  notSaved: readonly SetupChoice[];
  /** Saving was asked for and did not happen. */
  keepOnSkip: () => void;
  /** Forgets what was only tried. */
  skip: () => void;
  /** Chosen before a reload and too large to keep, so it has to be chosen again. */
  lost: readonly SetupPicture[];
}

/** Puts what is not saved in the tab, and tells what a reload took away. */
function useKeptBrand(owner: string, brand: BrandDraft) {
  const [gone, setGone] = useState<readonly SetupPicture[]>([]);
  const [tried, setTried] = useState(false);
  const { look, pictures } = brand.unsaved;
  const lost = useMemo(() => gone.filter((kind) => !pictures[kind]), [gone, pictures]);
  const isOpen = brand.changed || lost.length > 0;
  const drafts = useMemo(
    () => (isOpen ? draftsOf({ look, pictures }, lost, tried) : []),
    [isOpen, look, pictures, lost, tried],
  );
  useKeptDraft({
    key: 'open-lms.setup-brand.v1',
    shape: Shape,
    owner,
    drafts,
    putBack: (kept) => {
      brand.putBack(kept);
      setGone(kept.lost);
      setTried(kept.tried);
    },
  });
  const settle = () => {
    setGone([]);
    setTried(false);
  };
  return { lost, tried, keepOnSkip: () => setTried(true), settle };
}

/** The brand as the Brand page has it. What is not saved yet is also kept through a reload. */
export function useSetupBrand(
  owner: string,
  current: BrandView,
  fallback: LearnerThemeId,
): SetupBrand {
  // A rejected icon cannot be retried. Reload should show the current one.
  const brand = useBrand(current, fallback, { discardConflictingIcon: true });
  const websiteEdits = useRef(newTurns());
  const savedEdits = useRef(newTurns());
  const { lost, tried, keepOnSkip, settle } = useKeptBrand(owner, brand);
  const publish = async () => {
    const isSaved = await brand.publish();
    if (isSaved) {
      // Only the logo and main color can be picked by hand in setup.
      const { logo, mainColor } = websiteEdits.current;
      savedEdits.current = { ...newTurns(), logo, mainColor };
      websiteEdits.current = { ...savedEdits.current };
      settle();
    }
    return isSaved;
  };
  const skip = () => {
    if (!tried) {
      websiteEdits.current = { ...savedEdits.current };
      brand.reset();
      settle();
    }
  };
  return {
    ...brand,
    websiteEdits,
    lost,
    notSaved: tried ? choicesIn(brand.unsaved) : [],
    keepOnSkip,
    publish,
    skip,
  };
}
