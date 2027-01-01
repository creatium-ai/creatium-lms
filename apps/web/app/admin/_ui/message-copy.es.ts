import type { Texts } from '../../_language/texts';
import type { MESSAGE_COPY } from './message-copy';

const people = (count: number): string => `${count} ${count === 1 ? 'persona' : 'personas'}`;

export const MESSAGE_ES: Texts<typeof MESSAGE_COPY> = {
  tryAgain: 'Volver a intentar',
  checking: 'Comprobando de nuevo.',
  stillFails: 'No funcionó. Puedes volver a intentarlo.',
  reload: 'Volver a cargar esta página',
  signIn: 'Iniciar sesión',
  signOut: 'Cerrar sesión',
  toMyLearning: 'Ir a mi aprendizaje',
  toSignIn: 'Ir al inicio de sesión',
  toHome: 'Ir al inicio',
  backTo: (place) => `Volver a ${place}`,
  myCourses: 'Mis cursos',
  reference: 'Referencia',
  copyReference: 'Copiar la referencia',
  withReference:
    'Vuelve a intentarlo. Si sigue ocurriendo, da esta referencia al equipo de soporte para que pueda averiguar qué pasó.',
  adminOf: (product) => `Administración de ${product}`,
  peopleLimit: (limit) =>
    `Este LMS tiene un límite de ${people(limit)}. Pregunta a la persona que lo gestiona.`,
  noPage: 'Página no encontrada',
  noAdminPage: {
    heading: 'Esta página no existe',
    title: 'No hay nada en esta dirección',
    body: 'El enlace puede ser antiguo o estar mal escrito. En el menú está todo lo que puedes abrir.',
  },
};
