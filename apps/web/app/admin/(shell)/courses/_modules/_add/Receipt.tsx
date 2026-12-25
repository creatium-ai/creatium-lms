'use client';

import type { JSX } from 'react';
import { RECEIPT as R } from './add-copy';
import * as S from './add-styles';
import { isBlank, nameOfNew } from './adding';
import { LessonIcon } from './ChooseStep';
import { isLinked, TO_PRACTICE, type Choice, type Tiled } from './choices';
import type { AddForm } from './useAddForm';
import type { Picking } from './usePicking';

interface ReceiptProps {
  choice: Choice | null;
  form: AddForm;
  picking: Pick<Picking, 'chosen'>;
  /** The module it goes to. */
  into: string;
  /** Why nothing more fits, or null. */
  limit: string | null;
}

/** What is about to be added, and where. */
function about({ choice, form, picking, into }: ReceiptProps): { what: string; where: string } {
  if (choice === 'library') {
    const { chosen } = picking;
    // By name: a search or a type can hide what is chosen.
    return chosen.length > 0
      ? { what: R.chosen(chosen.length), where: chosen.map(({ title }) => title).join(', ') }
      : { what: R.choose, where: R.place('', into) };
  }
  if (choice === 'package') {
    return { what: R.package, where: R.place(R.allLessons, into) };
  }
  if (isLinked(choice)) {
    return { what: R.of(choice, form.format), where: R.place(nameOfNew(form.values), into) };
  }
  return { what: '', where: '' };
}

const isTiled = (choice: Choice | null): choice is Tiled => choice !== null && choice !== 'library';

const isPractice = (choice: Choice | null): boolean =>
  TO_PRACTICE.some((practice) => practice === choice);

/** What the last press did, while there is nothing new to tell about. */
function saidOf({ choice, form, picking, limit }: ReceiptProps): string {
  const isTyping = isLinked(choice) && !isBlank(form.values);
  const isChoosing = choice === 'library' && picking.chosen.length > 0;
  return limit ?? (isTyping || isChoosing ? '' : (form.added.at(-1) ?? ''));
}

/** The start of the bottom bar: what is added and where, or what just was. */
export function Receipt(props: ReceiptProps): JSX.Element {
  const { choice } = props;
  const { what, where } = about(props);
  const said = saidOf(props);
  return (
    <S.Receipt>
      {isTiled(choice) ? (
        <S.Round data-tone={isPractice(choice) ? 'gold' : undefined}>
          <LessonIcon kind={choice} />
        </S.Round>
      ) : null}
      <div>
        {what ? <S.What>{what}</S.What> : null}
        {said ? null : <S.Where>{where}</S.Where>}
        <S.Where role="status">{said}</S.Where>
      </div>
    </S.Receipt>
  );
}
