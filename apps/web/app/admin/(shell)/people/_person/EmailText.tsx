import type { JSX } from 'react';

/** An email that goes on after its @ where the line is too short, not in the middle of a word. */
export function EmailText({ email }: { email: string }): JSX.Element {
  const at = email.lastIndexOf('@') + 1;
  return (
    <>
      {email.slice(0, at)}
      <wbr />
      {email.slice(at)}
    </>
  );
}
