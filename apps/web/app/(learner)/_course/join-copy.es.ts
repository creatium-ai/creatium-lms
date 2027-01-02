import type { Texts } from '../../_language/texts';
import type { JOIN_COPY } from './join-copy';

const ASK_FOR_CODE = 'Pídeselo a la persona que gestiona tus cursos.';

export const JOIN_ES: Texts<typeof JOIN_COPY> = {
  open: (title) => `Puedes inscribirte por tu cuenta en “${title}”.`,
  code: (title) => `Puedes unirte a “${title}” con su código. ${ASK_FOR_CODE}`,
  ask: (title) =>
    `Puedes pedir unirte a “${title}”. Recibirás una notificación cuando alguien responda.`,
  waitlist: (title) =>
    `“${title}” está completo. Apúntate a la lista de espera para conseguir la próxima plaza libre.`,
  requested: (title) =>
    `Has pedido unirte a “${title}”. Recibirás una notificación cuando alguien responda.`,
  waitlisted: (title) =>
    `“${title}” está completo. Estás en la lista de espera y tendrás la próxima plaza libre.`,
  unlisted: `Puedes unirte con su código. ${ASK_FOR_CODE}`,
};
