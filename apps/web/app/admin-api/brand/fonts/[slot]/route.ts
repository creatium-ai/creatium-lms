import { forwardFont, removeFontFile } from '../../../../_api/brand-fonts';
import { adminRoute } from '../../../admin-route';

export const PUT = adminRoute<unknown, { slot: string }>(({ params }, request) =>
  forwardFont(request, params.slot),
);

export const DELETE = adminRoute<unknown, { slot: string }>(({ params }, request) =>
  removeFontFile(request, params.slot),
);
