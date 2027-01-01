const TOLD: Readonly<Record<string, string>> = {
  name: 'name',
  email: 'email address',
  roles: 'role',
};
const PEOPLE: Readonly<Record<string, string>> = {
  off: 'not allowed',
  names: 'names only',
  emails: 'names and email addresses',
};

/** What an admin agreed to when an add-on was installed. */
export const ADDON_DETAILS: Readonly<Record<string, (value: string[]) => string>> = {
  addonDomain: ([domain]) => `Add-on: ${domain}`,
  toldFields: (fields) =>
    `Told about a learner: ${fields.map((field) => TOLD[field] ?? field).join(', ')}`,
  readsPeople: ([people = '']) => `People in a course: ${PEOPLE[people] ?? people}`,
};
