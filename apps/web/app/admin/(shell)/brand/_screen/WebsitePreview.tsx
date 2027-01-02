'use client';

import { Button, Spinner, TextField } from '@open-lms/maker-ui';
import { useEffect, useId, useRef, type JSX } from 'react';
import { COPY } from './copy';
import type { Website } from './use-website';
import { Form, SetupRow, ReadLabel, Result, Detail } from './website-styles';
import { whyUnread } from './website-summary';

interface PreviewProps {
  site: Website;
  disabled?: boolean;
}

export function WebsitePreview({ site, disabled }: PreviewProps): JSX.Element {
  const editing = useRef(false);
  if (site.setup) {
    return <SetupWebsite site={site} disabled={disabled} />;
  }
  const change = () => {
    editing.current = true;
    site.edit(site.address);
  };
  const problem = whyUnread(site.found);
  if (site.found && !problem) {
    return <SearchResult site={site} change={change} />;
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
      <Address
        site={site}
        editing={editing}
        disabled={disabled}
        problem={site.loading ? undefined : problem}
      />
      <Button
        variant="secondary"
        type="submit"
        disabled={disabled}
        startIcon={site.loading ? <Spinner size="xs" /> : undefined}
      >
        {site.loading ? 'Reading the website...' : 'Get my brand'}
      </Button>
    </Form>
  );
}

function SetupWebsite({ site, disabled }: PreviewProps) {
  const id = useId();
  return (
    <SetupRow aria-busy={site.loading || undefined}>
      <div>
        <label htmlFor={id}>Company website</label>
        <SetupStatus text={site.loading ? '' : site.summary} />
      </div>
      <Address site={site} id={id} disabled={disabled} />
      <Button
        data-read-website=""
        variant="secondary"
        type="button"
        disabled={disabled}
        onClick={() => void site.find()}
      >
        <ReadLabel>
          <span aria-hidden={site.loading}>Get my brand</span>
          <span aria-hidden={!site.loading}>
            <Spinner size="xs" />
            Reading...
          </span>
        </ReadLabel>
      </Button>
      {site.loading ? null : <Errors site={site} />}
    </SetupRow>
  );
}

function SetupStatus({ text }: { text: string }) {
  const short = text.endsWith(' added') ? 'Added' : undefined;
  return (
    <span role="status">
      <span>{text}</span>
      <span
        aria-hidden="true"
        data-short={short ?? (text === 'Your choices are kept' ? 'Kept' : undefined)}
      />
    </span>
  );
}

function Errors({ site }: { site: Website }) {
  return site.found?.errors.map((error) => (
    <Detail role="alert" key={error}>
      {error}
    </Detail>
  ));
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
      <span>From {site.address.trim()}</span>
      <Button ref={button} variant="tertiary" aria-label="Change website" onClick={change}>
        Change
      </Button>
      <Detail role="status">{site.summary}</Detail>
      <Errors site={site} />
    </Result>
  );
}

/** A button can be the one that reads it, or the one that goes on without it. */
function leave(site: Website, to: EventTarget | null) {
  if (!(to instanceof HTMLButtonElement)) {
    site.leave();
  }
}

function Address({
  site,
  id,
  editing,
  disabled,
  problem,
}: PreviewProps & { id?: string; editing?: React.RefObject<boolean>; problem?: string }) {
  return (
    <TextField
      id={id}
      size={site.setup ? 'lg' : 'md'}
      aria-label="Company website"
      required={!site.setup}
      disabled={disabled}
      onKeyDown={(event) => {
        if (site.setup && event.key === 'Enter' && !event.nativeEvent.isComposing) {
          event.preventDefault();
          void site.find();
        }
      }}
      onBlur={({ relatedTarget }) => leave(site, relatedTarget)}
      placeholder="yourcompany.com"
      inputMode="url"
      autoCapitalize="none"
      value={site.address}
      maxLength={300}
      error={problem && <span role="alert">{problem}</span>}
      ref={(input) => {
        if (input && editing?.current) {
          input.focus();
          editing.current = false;
        }
      }}
      onChange={(event) => site.edit(event.target.value)}
    />
  );
}
