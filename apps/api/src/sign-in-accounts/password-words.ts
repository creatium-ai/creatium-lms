// Longer than any sentence the server writes about a rule.
const RULE_AT_MOST = 200;

/** The server's sentence, unless it could give the password back to whoever typed it. */
export const ruleToShow = (rule: string | undefined, password: string): string | undefined =>
  rule !== undefined && rule.length <= RULE_AT_MOST && !rule.includes(password) ? rule : undefined;
