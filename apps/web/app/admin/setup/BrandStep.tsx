'use client';

import { TextField } from '@open-lms/maker-ui';
import { useId, useState, type JSX, type ReactNode } from 'react';
import { Failure } from '../(shell)/brand/_screen/Outcome';
import { ChooseButton, useDrop } from '../(shell)/brand/_screen/PictureButtons';
import type { BrandDraft } from '../(shell)/brand/_screen/use-brand';
import { useWebsite } from '../(shell)/brand/_screen/use-website';
import { WebsitePreview } from '../(shell)/brand/_screen/WebsitePreview';
import { BookMark } from '../../_brand/BookMark';
import { ChangePicture } from '../_brand/ChangePicture';
import { ColorDots } from '../_brand/ColorDots';
import * as B from './brand-styles';
import { BRAND as C } from './copy';
import { LmsPreview, type LmsPreviewProps } from './LmsPreview';
import { allNotSaved } from './not-saved';
import * as S from './setup-styles';
import { StepFrame, type StepBase } from './StepFrame';
import type { NameDraft } from './useName';
import type { SetupBrand } from './useSetupBrand';

function Logo({ brand }: { brand: BrandDraft }): JSX.Element {
  const own = brand.pictures.logo;
  const take = (file: File) => brand.pick('logo', file);
  const drop = useDrop(take);
  const label = own ? C.changeLogo : C.upload;
  return (
    <div>
      <S.Label>{C.logo}</S.Label>
      <ChooseButton
        label={label}
        onFile={take}
        render={(choose, reading) => (
          <B.LogoBox
            type="button"
            aria-label={label}
            disabled={brand.busy || reading}
            onClick={choose}
            {...drop}
          >
            {own ? (
              <img src={own} alt="" />
            ) : (
              <span>
                <BookMark size={28} />
                {C.upload}
              </span>
            )}
          </B.LogoBox>
        )}
      />
    </div>
  );
}

function Color({ brand }: { brand: BrandDraft }): JSX.Element {
  const id = useId();
  return (
    <div>
      <S.Label id={id}>{C.color}</S.Label>
      <B.Colors>
        <ColorDots
          labelledBy={id}
          value={brand.look.mainColor}
          logo={brand.pictures.logo}
          disabled={brand.busy}
          onChange={brand.setColor}
        />
      </B.Colors>
    </div>
  );
}

function Name({ name, busy }: { name: NameDraft; busy: boolean }): JSX.Element {
  return (
    <TextField
      ref={name.field}
      size="lg"
      label={C.name}
      placeholder={C.nameExample}
      name="organization"
      autoComplete="organization"
      value={name.typed}
      readOnly={busy}
      error={name.bad ? <span role="alert">{C.badName}</span> : undefined}
      onChange={(event) => name.type(event.target.value)}
    />
  );
}

export interface BrandStepProps extends StepBase {
  brand: SetupBrand;
  canReadWebsite: boolean;
  /** Only an install that was never told the company's name asks for it here. */
  name: NameDraft | null;
  preview: Pick<LmsPreviewProps, 'company' | 'person' | 'firstName'>;
  standard: string | null;
}

type PreviewProps = Pick<BrandStepProps, 'brand' | 'name' | 'preview' | 'standard'> & {
  busy: boolean;
};

/** The LMS as it is now, with one button to change its picture right there. */
function Preview({ brand, name, preview, standard, busy }: PreviewProps): JSX.Element {
  return (
    <LmsPreview
      {...preview}
      company={name?.typed.trim() || preview.company}
      logo={brand.pictures.logo}
      icon={brand.pictures.icon}
      look={brand.look}
      picture={brand.pictures.background ?? standard}
      corner={
        <ChangePicture
          label={C.changePicture}
          of={C.ofPicture}
          busy={busy}
          onFile={(file) => brand.pick('background', file)}
        />
      }
    />
  );
}

/** Why it was not saved, and that Skip loses none of it. */
function whyNot(brand: SetupBrand, name: NameDraft | null): ReactNode {
  const { message } = brand;
  const failed = message?.tone === 'failed' ? message : null;
  const notSaved = allNotSaved(name, brand.notSaved);
  const why = name?.problem ?? (failed && <Failure message={failed} />);
  const isKept = notSaved.length > 0 && !failed?.reload;
  return (
    why && (
      <>
        {why} {isKept ? C.skipKeeps(notSaved) : null}
      </>
    )
  );
}

/** Saves the name, then the brand, and goes on once nothing is left. */
function useSave(brand: SetupBrand, name: NameDraft | null, onNext: () => void) {
  const [saving, setSaving] = useState(false);
  const saveAll = async (): Promise<boolean> => {
    // A large picture may still be on its way in, and another one can be dropped at any moment.
    const settled = brand.watchReads();
    if (!(await settled()) || (name !== null && !(await name.save()))) {
      return false;
    }
    return (await settled()) && (await brand.publish()) && (await settled()) && brand.isAllLive();
  };
  const save = async () => {
    setSaving(true);
    const isDone = await saveAll();
    setSaving(false);
    if (isDone) {
      onNext();
    } else {
      brand.keepOnSkip();
    }
  };
  return { saving, save };
}

/** The logo and the color, with the company's own LMS next to them as they change. */
export function BrandStep(props: BrandStepProps): JSX.Element {
  const { brand, name, preview, standard, onNext, onSkip, canReadWebsite, ...frame } = props;
  const { brand: draft, site } = useWebsite(brand, 'setup');
  const { saving, save } = useSave(brand, name, onNext);
  const busy = saving || brand.busy || (name?.busy ?? false);
  const gone = brand.lost.length > 0 ? C.lost(brand.lost) : null;
  return (
    <StepFrame
      {...frame}
      step="brand"
      title={C.title}
      lead={C.lead}
      busy={busy}
      problem={whyNot(brand, name) ?? gone}
      onSubmit={() => {
        site.stop();
        void save();
      }}
      onSkip={() => {
        site.stop();
        onSkip();
      }}
      side={
        <S.Side>
          <Preview {...{ brand, name, preview, standard, busy }} />
        </S.Side>
      }
    >
      <S.Gap>
        {name ? <Name name={name} busy={busy} /> : null}
        {canReadWebsite ? <WebsitePreview site={site} disabled={busy} /> : null}
        <Logo brand={draft} />
        <Color brand={draft} />
      </S.Gap>
    </StepFrame>
  );
}
