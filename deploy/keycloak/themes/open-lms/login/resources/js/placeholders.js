// Examples in the empty fields of Keycloak's own pages. Its field template has no place for them, and
// a copy of that template would go stale. Without this script the pages work the same.
const EXAMPLES = {
  username: 'you@company.com',
  password: 'Your password',
  'password-new': 'Create a password',
  'password-confirm': 'Type it again',
};

document.addEventListener('DOMContentLoaded', () => {
  for (const [id, example] of Object.entries(EXAMPLES)) {
    const field = document.getElementById(id);
    if (field instanceof HTMLInputElement && !field.placeholder) {
      field.placeholder = example;
    }
  }
});
