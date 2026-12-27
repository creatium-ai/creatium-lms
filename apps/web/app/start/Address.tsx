'use client';

import { CompanySlug, RESERVED_COMPANY_SLUGS } from '@open-lms/contracts';
import { Button, TextField } from '@open-lms/maker-ui';
import { useEffect, useRef, useState, type JSX } from 'react';
import { VisuallyHidden } from '../admin/_ui/parts';
import { START as C } from './copy';
import { ERROR } from './problems';
import * as S from './start-styles';
import type { SignUpForm } from './useSignUp';

interface AddressProps {
  form: SignUpForm;
  origin: string;
}

const siteOf = (origin: string): string => origin.replace(/^https?:\/\//, '');

const freeCopy = (slug: string, free: string): string =>
  RESERVED_COMPANY_SLUGS.has(slug) ? C.reserved(free) : C.taken(free);

const Hint = ({ address, said }: { address: string; said: string }): JSX.Element => (
  <>
    {`${address} `}
    <span role="status" style={{ display: 'block' }}>
      {said}
    </span>
  </>
);

/** Problems that are put right in this field. */
const WRONG = ['slug', 'reserved', 'taken'] as const;
const wrongIn = ({ problem }: SignUpForm) => WRONG.find((one) => one === problem);

function AddressField({ form, origin }: AddressProps): JSX.Element {
  const input = useRef<HTMLInputElement>(null);
  const { slug, edit, alternative } = form.address;
  const readOnly = form.busy !== undefined;
  const problem = wrongIn(form);
  const wrong = problem && ERROR[problem];
  const said = alternative && !wrong ? freeCopy(slug, alternative) : '';
  const take = (free: string) => {
    edit(free);
    input.current?.focus();
  };
  useEffect(() => input.current?.focus(), []);
  return (
    <S.OpenAddress>
      <TextField
        ref={input}
        label={C.address}
        size="lg"
        readOnly={readOnly}
        value={slug}
        maxLength={CompanySlug.maxLength ?? undefined}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        hint={<Hint address={`${siteOf(origin)}/${slug}`} said={said} />}
        error={wrong ? <span role="alert">{wrong}</span> : undefined}
        onChange={(event) => edit(event.target.value)}
      />
      {alternative ? (
        <Button variant="secondary" disabled={readOnly} onClick={() => take(alternative)}>
          {C.use(alternative)}
        </Button>
      ) : null}
    </S.OpenAddress>
  );
}

/** Made from the name. Most people never touch it, so its field is there only when asked for. */
export function Address({ form, origin }: AddressProps): JSX.Element | null {
  const [asked, setAsked] = useState(false);
  const { slug } = form.address;
  if (asked || wrongIn(form)) {
    return <KeepOpen form={form} origin={origin} onOpen={() => setAsked(true)} />;
  }
  if (slug === '') {
    return null;
  }
  const address = `${siteOf(origin)}/${slug}`;
  return (
    <S.Address>
      <VisuallyHidden>{C.addressNow(address)}</VisuallyHidden>
      <span aria-hidden="true">{address}</span>
      <S.TextButton type="button" aria-label={C.changeAddress} onClick={() => setAsked(true)}>
        {C.change}
      </S.TextButton>
    </S.Address>
  );
}

/** A field opened by a problem stays while the problem is being put right. */
function KeepOpen({ onOpen, ...props }: AddressProps & { onOpen: () => void }): JSX.Element {
  const first = useRef(onOpen);
  useEffect(() => first.current(), []);
  return <AddressField {...props} />;
}
