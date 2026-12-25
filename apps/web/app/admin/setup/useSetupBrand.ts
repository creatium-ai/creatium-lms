import { BrandLook, PictureBody, type LearnerThemeId } from '@open-lms/contracts';
import { useMemo, useState } from 'react';
import { z } from 'zod';
import type { BrandView } from '../../_api/brand';
import { useBrand, type BrandDraft, type Unsaved } from '../(shell)/brand/_screen/use-brand';
import { useKeptDraft } from './useKeptDraft';

/** The pictures setup asks for. */
const PICTURES = ['logo', 'background'] as const;
export type SetupPicture = (typeof PICTURES)[number];

/** What to leave out when the tab has no room for everything, the least first. */
const LEFT_OUT: readonly (readonly SetupPicture[])[] = [[], ['background'], ['logo'], PICTURES];

const Picture = PictureBody.optional();
const Shape = z.object({
  owner: z.string(),
  look: BrandLook.nullable(),
  pictures: z.object({ logo: Picture, background: Picture }),
  lost: z.array(z.enum(PICTURES)).readonly(),
});

const draftsOf = ({ look, pictures }: Unsaved, lost: readonly SetupPicture[]) =>
  LEFT_OUT.map((out) => {
    const kept = (kind: SetupPicture) =>
      out.includes(kind) ? undefined : (pictures[kind] ?? undefined);
    return {
      look,
      pictures: { logo: kept('logo'), background: kept('background') },
      lost: PICTURES.filter((kind) => (pictures[kind] ? out : lost).includes(kind)),
    };
  });

export interface SetupBrand extends BrandDraft {
  /** Chosen before a reload and too large to keep, so it has to be chosen again. */
  lost: readonly SetupPicture[];
}

/** The brand as the Brand page has it. What is not saved yet is also kept through a reload. */
export function useSetupBrand(
  owner: string,
  current: BrandView,
  fallback: LearnerThemeId,
): SetupBrand {
  const brand = useBrand(current, fallback);
  const [gone, setGone] = useState<readonly SetupPicture[]>([]);
  const { changed } = brand;
  const { look, pictures } = brand.unsaved;
  const lost = useMemo(() => gone.filter((kind) => !pictures[kind]), [gone, pictures]);
  const drafts = useMemo(
    () => (changed || lost.length > 0 ? draftsOf({ look, pictures }, lost) : []),
    [changed, look, pictures, lost],
  );
  useKeptDraft({
    key: 'open-lms.setup-brand.v1',
    shape: Shape,
    owner,
    drafts,
    putBack: (kept) => {
      brand.putBack(kept);
      setGone(kept.lost);
    },
  });
  return {
    ...brand,
    lost,
    publish: async () => {
      const isSaved = await brand.publish();
      if (isSaved) {
        setGone([]);
      }
      return isSaved;
    },
    reset: () => {
      brand.reset();
      setGone([]);
    },
  };
}
