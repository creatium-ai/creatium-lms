const photos = new Set([
  'two-people-plans',
  'desk-forest',
  'notebook-window',
  'team-table',
  'two-people-notes',
  'desk-sunset',
  'phone-notes',
  'laptop-window',
]);

export function coverPath(key) {
  if (photos.has(key)) {
    return '../../web/app/admin/(shell)/courses/_cover/photos/' + key + '.webp';
  }
}
