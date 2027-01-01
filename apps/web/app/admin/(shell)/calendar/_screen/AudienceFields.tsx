import { Button, Notice, Select } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { AudiencePicker } from '../../courses/_assigned/AudiencePicker';
import { CoursePicker } from '../../courses/_assigned/CoursePicker';
import { Said } from '../../settings/sign-in/_screen/styles';
import { FORM as F, takeText } from '../_copy';
import type { AudienceChange, AudienceDraft, DraftErrors } from '../_state/check';
import * as S from './styles';
import { fieldId } from './useEvent';

/** As much of a form as it takes to choose. */
export interface AudienceForm {
  draft: AudienceDraft;
  errors: DraftErrors;
  set: (change: AudienceChange) => void;
}

/** The pickers have no place for an error of their own, so it stands under them. */
const Problem = ({ id, text }: { id: string; text?: string }): JSX.Element | null =>
  text === undefined ? null : (
    <Said id={id} tabIndex={-1}>
      <Notice tone="warning" role="alert">
        {text}
      </Notice>
    </Said>
  );

/** Groups and teams are picked one at a time; those picked stand under the field. */
function ChosenGroups({ draft, errors, set }: AudienceForm): JSX.Element {
  const { chosen } = draft;
  return (
    <>
      <AudiencePicker
        picked={null}
        disabled={false}
        onPick={({ kind, id, name }) => {
          if (!chosen.some((one) => one.id === id)) {
            set({ chosen: [...chosen, { kind, id, name }] });
          }
        }}
      />
      {chosen.length > 0 ? (
        <S.Chosen aria-label={F.chosen}>
          {chosen.map(({ id, name }) => (
            <S.ChosenRow key={id}>
              <span>{name}</span>
              <Button
                size="sm"
                variant="tertiary"
                aria-label={takeText(name)}
                onClick={() => set({ chosen: chosen.filter((one) => one.id !== id) })}
              >
                {F.take}
              </Button>
            </S.ChosenRow>
          ))}
        </S.Chosen>
      ) : null}
      <Problem id={fieldId('chosen')} text={errors.chosen} />
    </>
  );
}

/** Who an event is for. `forAll` is false for someone who may plan for a course alone. */
export function AudienceFields({ form, forAll }: { form: AudienceForm; forAll: boolean }) {
  const { draft, errors, set } = form;
  return (
    <>
      {forAll ? (
        <Select
          id={fieldId('who')}
          label={F.who}
          error={errors.who}
          options={F.whoOptions}
          value={draft.who}
          onChange={(who) => set({ who: who as AudienceChange['who'] })}
        />
      ) : null}
      {draft.who === 'chosen' ? <ChosenGroups {...form} /> : null}
      {draft.who === 'course' ? (
        <>
          <CoursePicker
            label={F.course}
            distinguishTitles
            picked={draft.course}
            disabled={false}
            onPick={({ id, title }) => set({ course: { id, title } })}
          />
          <Problem id={fieldId('course')} text={errors.course} />
        </>
      ) : null}
    </>
  );
}
