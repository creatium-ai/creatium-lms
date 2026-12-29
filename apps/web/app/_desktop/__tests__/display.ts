const file = (name: string) => ({ name, sha256: 'a'.repeat(64), bytes: 120000000 });
const base = 'https://example.org/files/';
export const files = {
  base,
  version: '1.0.0',
  windows: file('Setup.exe'),
  apple: file('Apple.dmg'),
  intel: file('Intel.dmg'),
};
export const company = { id: 'school', name: 'Example School', icon: '/learner-api/me/icon?v=1' };
export const address = 'https://learn.example.org/team';
export const link = 'https://learn.example.org/settings/desktop?address=team';
