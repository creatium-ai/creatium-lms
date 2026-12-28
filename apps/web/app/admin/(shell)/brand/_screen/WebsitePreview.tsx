'use client';

import { Button, SectionCard, Spinner, TextField } from '@open-lms/maker-ui';
import { useEffect, useRef, type JSX } from 'react';
import { COPY } from './copy';
import type { Website } from './use-website';
import { Form, Result, Detail } from './website-styles';

export function WebsitePreview({ site }: { site: Website }): JSX.Element {
  const editing = useRef(false);
  const change = () => {
    editing.current = true;
    site.edit(site.address);
  };

  return (
    <SectionCard title={COPY.website}>
      {site.found ? (
        <SearchResult site={site} change={change} />
      ) : (
        <Form
          aria-busy={site.loading || undefined}
          onSubmit={(event) => {
            event.preventDefault();
            void site.find();
          }}
        >
          <Address site={site} editing={editing} />
          <Button type="submit" startIcon={site.loading ? <Spinner size="xs" /> : undefined}>
            {site.loading ? 'Reading the website...' : 'Get my brand'}
          </Button>
        </Form>
      )}
    </SectionCard>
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
    <Result>
      <div>
        {site.address.trim()}
        <Detail role="status">{site.summary}</Detail>
        {site.found?.errors.map((error) => (
          <Detail role="alert" key={error}>
            {error}
          </Detail>
        ))}
      </div>
      <Button ref={button} variant="secondary" aria-label="Change website" onClick={change}>
        Change
      </Button>
    </Result>
  );
}

function Address({ site, editing }: { site: Website; editing: React.RefObject<boolean> }) {
  return (
    <TextField
      aria-label="Company website"
      required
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
