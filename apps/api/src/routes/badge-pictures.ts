import {
  BadgePictureParams,
  BrandPicture,
  type BadgePictureBody,
  type NewBadgeBody,
} from '@open-lms/contracts';
import {
  findBadgePicture,
  type BadgePictureRow,
  type Database,
  type NewBadgePicture,
} from '@open-lms/db';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { checkBadgePicture, pictureOf } from './picture.js';

const noPicture = (): ApiError => new ApiError('not_found', 'There is no such picture');

async function read(body: BadgePictureBody): Promise<NewBadgePicture> {
  const { bytes } = pictureOf(body);
  await checkBadgePicture(bytes);
  return { contentType: body.contentType, bytes };
}

/** What a save says of the picture, once the bytes are what it says they are. */
export async function pictureIn({
  picture,
}: Pick<NewBadgeBody, 'picture'>): Promise<{ picture: NewBadgePicture | null | undefined }> {
  return { picture: picture && (await read(picture)) };
}

export function answerPicture(row: BadgePictureRow | undefined): BrandPicture {
  if (!row) {
    throw noPicture();
  }
  const { version, contentType, bytes } = row;
  return { version, contentType, data: bytes.toString('base64') };
}

/** The picture of a badge, for anyone of the company: its badges are no secret there. */
export function registerBadgePictures(api: Api, db: () => Database): void {
  api.route({
    method: 'get',
    path: '/me/badge-pictures/:version',
    access: 'signed-in',
    params: BadgePictureParams,
    response: BrandPicture,
    errors: ['not_found'],
    handler: async ({ principal: { organisationId }, params: { version } }) =>
      answerPicture(await findBadgePicture(db(), organisationId, version)),
  });
}
