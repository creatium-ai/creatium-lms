/** All that comes after the last @. Another name under a domain is not that domain. */
export const domainOf = (email: string): string =>
  email.slice(email.lastIndexOf('@') + 1).toLowerCase();
