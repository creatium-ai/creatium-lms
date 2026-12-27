const id = '[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}';
export const learner = new RegExp(
  '^/(?:learner|courses(?:/' + id + '(?:/items/' + id + ')?)?)$',
  'i',
);
