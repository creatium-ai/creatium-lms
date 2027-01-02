import type { LANGUAGE_COPY } from './copy';
import type { Texts } from './texts';

export const LANGUAGE_ES: Texts<typeof LANGUAGE_COPY> = {
  title: 'Idioma',
  likeCompany: (name) => `El mismo que tu empresa (${name})`,
  companyNote: 'Para todas las personas que no hayan elegido el suyo.',
  placeholder: 'Elige un idioma',
  partly:
    'Por ahora solo están traducidas las páginas de inicio de sesión y algunos mensajes. El resto está en inglés.',
  saving: 'Guardando…',
  saved: 'Guardado.',
  failed: 'No se pudo guardar. Vuelve a intentarlo en un momento.',
  unsure:
    'No llegó ninguna respuesta, así que quizá no se guardó. Vuelve a cargar la página para comprobarlo.',
  notRead: 'No se pudo leer este ajuste. Vuelve a cargar la página para intentarlo de nuevo.',
};
