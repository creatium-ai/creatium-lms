import { BADGE_LIMITS, BadgeShape, type BrandLook } from '@open-lms/contracts';
import {
  Button,
  ConfirmDialog,
  RadioGroup,
  SectionCard,
  Switch,
  TextArea,
  TextField,
} from '@open-lms/maker-ui';
import type { FormEvent, JSX } from 'react';
import { BadgeDrawing } from '../../../../../_badges/BadgePicture';
import { Form } from '../../sign-in/_screen/styles';
import { FORM, REMOVE, SHAPES } from '../_copy';
import type { BadgeFormData } from '../_state/form-data';
import { GoalFields } from './GoalFields';
import { PictureField } from './PictureField';
import * as S from './styles';
import type { BadgeFormState } from './useBadgeForm';

const SHAPE_SIZE = 32;

function ShapeField({ form, colors }: { form: BadgeFormState; colors: BrandLook }): JSX.Element {
  const { draft, set } = form;
  const options = BadgeShape.options.map((value) => ({
    value,
    label: (
      <S.Shape>
        <BadgeDrawing shape={value} colors={colors} size={SHAPE_SIZE} />
        {SHAPES[value]}
      </S.Shape>
    ),
  }));
  return (
    <RadioGroup
      label={FORM.shape}
      hint={FORM.shapeNote}
      orientation="horizontal"
      options={options}
      value={draft.shape}
      onChange={(shape) => set({ shape: BadgeShape.catch(draft.shape).parse(shape) })}
    />
  );
}

function Words({ form }: { form: BadgeFormState }): JSX.Element {
  const { draft, errors, set } = form;
  return (
    <>
      <TextField
        label={FORM.name}
        placeholder={FORM.nameHint}
        value={draft.name}
        maxLength={BADGE_LIMITS.name}
        autoComplete="off"
        error={errors.name}
        onChange={(event) => set({ name: event.target.value })}
      />
      <TextArea
        label={FORM.about}
        placeholder={FORM.aboutHint}
        rows={2}
        value={draft.about}
        maxLength={BADGE_LIMITS.about}
        error={errors.about}
        onChange={(event) => set({ about: event.target.value.replaceAll(/[\r\n]+/g, ' ') })}
      />
    </>
  );
}

function Buttons({ form }: { form: BadgeFormState }): JSX.Element {
  const { deleting, changes, save } = form;
  const { pending } = changes;
  return (
    <S.Buttons>
      <Button type="submit" loading={pending} busyLabel={FORM.saving} onClick={save}>
        {FORM.save}
      </Button>
      {deleting ? (
        <>
          <Button variant="tertiary" disabled={pending} onClick={deleting.ask}>
            {REMOVE.button}
          </Button>
          <ConfirmDialog
            open={deleting.asking}
            tone="danger"
            title={REMOVE.title}
            message={REMOVE.message}
            confirmLabel={REMOVE.button}
            onClose={deleting.close}
            onConfirm={deleting.confirm}
          />
        </>
      ) : null}
    </S.Buttons>
  );
}

/** What a badge says and looks like, and what gives it. */
export function BadgeForm({ form, colors, paths }: BadgeFormData & { form: BadgeFormState }) {
  const { draft, set, isNew } = form;
  return (
    <SectionCard title={FORM.badge}>
      <Form
        noValidate
        aria-label={FORM.badge}
        onSubmit={(event: FormEvent) => event.preventDefault()}
      >
        <Words form={form} />
        {draft.picture === null ? <ShapeField form={form} colors={colors} /> : null}
        <PictureField form={form} colors={colors} />
        <GoalFields form={form} paths={paths} />
        {isNew ? null : (
          <Switch {...FORM.active} checked={draft.active} onChange={(active) => set({ active })} />
        )}
        <Buttons form={form} />
      </Form>
    </SectionCard>
  );
}
