import type { Texts } from '../_language/texts';
import type { CHOOSE_COPY, ROLE_COPY } from './copy';

export const CHOOSE_ES: Texts<typeof CHOOSE_COPY> = {
  title: 'Elige tu LMS',
  newLms: 'Nuevo LMS',
};

const ADMIN = 'Administrador';

export const ROLES_ES: Texts<typeof ROLE_COPY> = {
  it_admin: ADMIN,
  admin: ADMIN,
  author: 'Creador',
  manager: 'Responsable',
  auditor: 'Auditor',
  learner: 'Estudiante',
};
