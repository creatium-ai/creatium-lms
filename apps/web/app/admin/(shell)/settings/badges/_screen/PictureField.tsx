import type { BrandLook } from '@open-lms/contracts';
import { Button } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { BadgePicture } from '../../../../../_badges/BadgePicture';
import { ChooseButton, useDrop } from '../../../brand/_screen/PictureButtons';
import { PICTURE } from '../_copy';
import { badgePictureOf, PICTURE_TYPES } from '../_state/read-picture';
import * as S from './styles';
import type { BadgeFormState } from './useBadgeForm';

const ACCEPT = PICTURE_TYPES.join(',');

interface PictureFieldProps {
  form: BadgeFormState;
  colors: BrandLook;
}

/** A picture of the company's own in place of the shape. It is kept with the next save. */
export function PictureField({ form, colors }: PictureFieldProps): JSX.Element {
  const { draft, set } = form;
  const [problem, setProblem] = useState<string | null>(null);
  const choose = async (file: File): Promise<void> => {
    const read = await badgePictureOf(file);
    setProblem('problem' in read ? read.problem : null);
    if ('body' in read) {
      const { contentType, data } = read.body;
      set({ picture: `data:${contentType};base64,${data}`, newPicture: read.body });
    }
  };
  const drop = useDrop(choose);
  const remove = (): void => {
    setProblem(null);
    set({ picture: null, newPicture: null });
  };
  return (
    <S.Picture role="group" aria-label={PICTURE.label} {...drop}>
      <S.PictureName>{PICTURE.label}</S.PictureName>
      <S.Beside>
        <BadgePicture shape={draft.shape} colors={colors} picture={draft.picture} size={64} />
        <S.Buttons>
          <ChooseButton label={PICTURE.choose} accept={ACCEPT} onFile={choose} />
          {draft.picture === null ? null : (
            <Button variant="tertiary" onClick={remove}>
              {PICTURE.remove}
            </Button>
          )}
        </S.Buttons>
      </S.Beside>
      <S.Soft>{PICTURE.hint}</S.Soft>
      {problem === null ? null : <S.Problem role="alert">{problem}</S.Problem>}
    </S.Picture>
  );
}
