// Keep comma grouping in 1,200 and 1,200%. A leading zero or a spaced percent
// sign suggests decimal-comma formatting instead (0,125 or 3,125 %).
const FRACTION = /^[+-]?0,\d+$/;
const SPACED_PERCENT = /^[+-]?\d+,\d+\s+%$/;
const DECIMAL_COMMA = /^[+-]?(?:\d{1,3}(?:\.\d{3})+|\d+),\d{1,2}$/;
const NUMERAL = /^[+-]?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)$/;
const DOTS_GROUP = /^[+-]?\d{1,3}(?:\.\d{3})+$/;
const DOTS_GROUP_TWICE = /^[+-]?\d{1,3}(?:\.\d{3}){2,}$/;

const signedOf = (text: string): string => text.replace('−', '-');

/** The printed amount, without currency conversion or rescaling percentages. */
const amountOf = (signed: string): string =>
  /[%\p{Sc}]$/u.test(signed)
    ? signed.replace(/[%\p{Sc}]$/u, '').trimEnd()
    : signed.replace(/^([+-])\p{Sc}\s*(?=[\d.])|^\p{Sc}\s*/u, '$1');

function hasDecimalComma(text: string): boolean {
  const signed = signedOf(text);
  const amount = amountOf(signed);
  return DECIMAL_COMMA.test(amount) || FRACTION.test(amount) || SPACED_PERCENT.test(signed);
}

/**
 * Reads the cells of one column; NaN for what is no amount. "1.000" alone can be one or a thousand:
 * it is a thousand where another cell has a decimal comma, or dots that group twice.
 */
export function amountsIn(column: readonly string[]): (text: string) => number {
  const dotsGroup = column.some(
    (text) => hasDecimalComma(text) || DOTS_GROUP_TWICE.test(amountOf(signedOf(text))),
  );
  return (text) => {
    const amount = amountOf(signedOf(text));
    if (hasDecimalComma(text) || (dotsGroup && DOTS_GROUP.test(amount))) {
      return Number(amount.replaceAll('.', '').replace(',', '.'));
    }
    return NUMERAL.test(amount) ? Number(amount.replaceAll(',', '')) : NaN;
  };
}
