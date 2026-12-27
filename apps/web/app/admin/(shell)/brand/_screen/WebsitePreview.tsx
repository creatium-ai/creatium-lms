'use client';

import type { WebsiteBrandAnswer } from '@open-lms/contracts';
import { Button, ChevronDownIcon, TextField } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { VisuallyHidden } from '../../../_ui/parts';
import { failureOf } from './copy';
import { websiteColors } from './site-choice';
import type { BrandDraft } from './use-brand';
import { useWebsite } from './use-website';
import { Choices, Panel, Row, Rows } from './website-styles';
import { PictureOptions } from './PictureOptions';

interface Props {
  brand: BrandDraft;
  ownAddress?: boolean;
}

const problems = {
  idle: '',
  loading: 'Reading the website…',
  company_closed: failureOf('company_closed'),
  company_changed: failureOf('company_changed'),
  deactivated: failureOf('deactivated'),
  invalid: 'Check the website address and try again.',
  busy: 'Please wait a moment before trying again.',
  refused: 'Ask an administrator for permission to read website suggestions.',
  signed_out: 'Sign in again to look up a website.',
  failed: 'We couldn’t read this website. Try again or choose your own colors and pictures below.',
};

function Colors({ answer, brand }: { answer: WebsiteBrandAnswer; brand: BrandDraft }): JSX.Element {
  const colors = websiteColors(answer.brand);
  if (!colors.length) {
    return <p role="status">No colors found. You can choose a color below.</p>;
  }
  return (
    <Choices role="group" aria-label="Website colors">
      {colors.map((color) => (
        <button
          type="button"
          key={color}
          aria-label={color}
          disabled={brand.busy}
          onClick={() => brand.setColor(color)}
          aria-pressed={brand.look.mainColor === color}
        >
          <i aria-hidden="true" style={{ backgroundColor: color }} />
        </button>
      ))}
    </Choices>
  );
}

function found(count: number, item: 'color' | 'picture'): string {
  if (count === 0) {
    return '';
  }
  return `${count} ${item}${count === 1 ? '' : 's'} found.`;
}

function Reports({
  site,
  brand,
  ownAddress,
}: Props & { site: ReturnType<typeof useWebsite> }): JSX.Element {
  const { look, pictures } = site;
  const colors = look.kind === 'ready' ? websiteColors(look.value.brand).length : 0;
  const images =
    pictures.kind === 'ready' ? pictures.value.logos.length + pictures.value.photos.length : 0;
  return (
    <>
      <VisuallyHidden role="status">{found(colors, 'color')}</VisuallyHidden>
      <VisuallyHidden role="status">{found(images, 'picture')}</VisuallyHidden>
      {look.kind === 'ready' ? (
        <Colors answer={look.value} brand={brand} />
      ) : (
        problems[look.kind] && <p role="status">{problems[look.kind]}</p>
      )}
      {pictures.kind === 'ready' ? (
        <PictureOptions pictures={pictures.value} brand={brand} ownAddress={ownAddress} />
      ) : (
        problems[pictures.kind] && <p role="status">{problems[pictures.kind]}</p>
      )}
    </>
  );
}

function Address({ site }: { site: ReturnType<typeof useWebsite> }): JSX.Element {
  return (
    <TextField
      label="Company website"
      placeholder="example.com"
      inputMode="url"
      autoCapitalize="none"
      value={site.address}
      maxLength={300}
      onChange={(event) => site.edit(event.target.value)}
      hint="Choose what to use. Your changes stay private until you publish."
    />
  );
}

export function WebsitePreview({ brand, ownAddress }: Props): JSX.Element {
  const site = useWebsite();
  const [open, setOpen] = useState(false);
  const disabled = !site.address.trim() || brand.busy;
  return (
    <Panel onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>
        Use your company website
        <ChevronDownIcon aria-hidden="true" />
      </summary>
      {open && (
        <Rows>
          <Address site={site} />
          <Row>
            <Button
              variant="secondary"
              disabled={disabled}
              loading={site.look.kind === 'loading'}
              busyLabel="Finding colors"
              onClick={() => void site.findLook()}
            >
              Find colors
            </Button>
            <Button
              variant="secondary"
              disabled={disabled}
              loading={site.pictures.kind === 'loading'}
              busyLabel="Finding pictures"
              onClick={() => void site.findPictures()}
            >
              Find pictures
            </Button>
          </Row>
          <Reports site={site} brand={brand} ownAddress={ownAddress} />
        </Rows>
      )}
    </Panel>
  );
}
