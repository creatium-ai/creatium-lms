/** The API's rule: neither capital letters nor the spaces around a name make another category. */
export const sameCategory = (a: string, b: string): boolean =>
  a.trim().toLowerCase() === b.trim().toLowerCase();
