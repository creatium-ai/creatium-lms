import { Fragment, type JSX } from 'react';

// Letters that a line of a person's page takes at any width, in the smaller heading.
const LINE = 26;
// The same in a heading of the usual size.
const LARGE_LINE = 18;

/** What stands before the @, with it, and what comes after. */
function halvesOf(email: string): string[] {
  const at = email.lastIndexOf('@') + 1;
  return [email.slice(0, at), email.slice(at)];
}

/** Whether a half of it is too long for a line of large letters. */
export const isLongEmail = (email: string): boolean =>
  halvesOf(email).some(({ length }) => length > LARGE_LINE);

/** A half that no line takes goes on after a dot. */
const partsOf = (half: string): string[] =>
  (half.length > LINE && half.match(/[^.]*\.|[^.]+$/g)) || [half];

/** An email that goes on after its @ where the line is too short, not in the middle of a word. */
export function EmailText({ email }: { email: string }): JSX.Element {
  return (
    <>
      {halvesOf(email)
        .flatMap(partsOf)
        .map((part, index) => (
          <Fragment key={index}>
            {index > 0 ? <wbr /> : null}
            {part}
          </Fragment>
        ))}
    </>
  );
}
