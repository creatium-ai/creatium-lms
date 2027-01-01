/** The parts of a company policy that can be changed. */
export const POLICY_FIELDS: Readonly<Record<string, string>> = {
  title: 'title',
  content: 'text or link',
  mustAccept: 'whether people must accept it',
};

/** The lines about a version of a policy that was published. */
export const POLICY_DETAILS: Readonly<Record<string, (value: string[]) => string>> = {
  policyVersion: ([version]) => `Version ${version}`,
  acceptAgain: ([again]) =>
    again === 'yes' ? 'Everyone has to accept it' : 'Earlier acceptances still count',
};
