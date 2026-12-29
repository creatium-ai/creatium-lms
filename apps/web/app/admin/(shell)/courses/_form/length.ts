export const WHOLE = /^\d{1,5}$/;
/** A length as it is typed. No length yet: both left empty. */
interface TypedLength {
  minutes: string;
  seconds: string;
}
type Length = { ok: true; seconds: number | null } | { ok: false };

const wholeOrEmpty = (value: string): boolean => value === '' || WHOLE.test(value);

/** Minutes and seconds as typed, in seconds. Both left empty: no length yet. */
export function lengthOf(minutes: string, seconds: string): Length {
  const [m, s] = [minutes.trim(), seconds.trim()];
  if (m === '' && s === '') {
    return { ok: true, seconds: null };
  }
  if (!wholeOrEmpty(m) || !wholeOrEmpty(s) || Number(s || 0) > 59) {
    return { ok: false };
  }
  return { ok: true, seconds: Number(m || 0) * 60 + Number(s || 0) };
}

export const secondsOf = ({ minutes, seconds }: TypedLength): number | null => {
  const length = lengthOf(minutes, seconds);
  return length.ok ? length.seconds : null;
};

export const typedLength = (total: number | null): TypedLength =>
  total === null
    ? { minutes: '', seconds: '' }
    : { minutes: String(Math.floor(total / 60)), seconds: String(total % 60) };
