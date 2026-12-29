'use client';

import { Button, Spinner, TextField } from '@open-lms/maker-ui';
import { useEffect, useRef, type JSX } from 'react';
import { COPY } from './copy';
import type { Website } from './use-website';
import { Form, SetupRow, Result, Detail } from './website-styles';

interface PreviewProps {
  site: Website;
  disabled?: boolean;
}

export function WebsitePreview({ site, disabled }: PreviewProps): JSX.Element {
  const editing = useRef(false);
  const change = () => {
    editing.current = true;
    site.edit(site.address);
  };
  if (site.found) {
    return <SearchResult site={site} change={change} />;
  }
  const fields = (
    <>
      <Address site={site} editing={editing} disabled={disabled} />
      <Button
        variant="secondary"
        type={site.setup ? 'button' : 'submit'}
        disabled={disabled}
        onClick={site.setup ? () => void site.find() : undefined}
        startIcon={site.loading ? <Spinner size="xs" /> : undefined}
      >
        {site.loading ? 'Reading the website...' : 'Get my brand'}
      </Button>
    </>
  );
  if (site.setup) {
    return <SetupRow aria-busy={site.loading || undefined}>{fields}</SetupRow>;
  }
  return (
    <Form
      aria-label={COPY.website}
      aria-busy={site.loading || undefined}
      onSubmit={(event) => {
        event.preventDefault();
        void site.find();
      }}
    >
      {fields}
    </Form>
  );
}

function SearchResult({ site, change }: { site: Website; change: () => void }) {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (document.activeElement === document.body) {
      button.current?.focus();
    }
  }, []);
  return (
    <Result data-setup={site.setup || undefined}>
      <span>From {site.address.trim()}</span>
      <Button ref={button} variant="tertiary" aria-label="Change website" onClick={change}>
        Change
      </Button>
      <Detail role="status">{site.summary}</Detail>
      {site.found?.errors.map((error) => (
        <Detail role="alert" key={error}>
          {error}
        </Detail>
      ))}
    </Result>
  );
}

function Address({
  site,
  editing,
  disabled,
}: PreviewProps & { editing: React.RefObject<boolean> }) {
  return (
    <TextField
      label={site.setup ? 'Company website' : undefined}
      aria-label="Company website"
      required={!site.setup}
      disabled={disabled}
      onKeyDown={(event) => {
        if (site.setup && event.key === 'Enter' && !event.nativeEvent.isComposing) {
          event.preventDefault();
          void site.find();
        }
      }}
      placeholder="yourcompany.com"
      inputMode="url"
      autoCapitalize="none"
      value={site.address}
      maxLength={300}
      ref={(input) => {
        if (input && editing.current) {
          input.focus();
          editing.current = false;
        }
      }}
      onChange={(event) => site.edit(event.target.value)}
    />
  );
}
