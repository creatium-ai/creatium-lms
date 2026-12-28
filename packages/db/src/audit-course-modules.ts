import { id } from './audit-roles.js';

export type ItemRestored = { itemId: string };
export const itemRestored = ({ itemId }: ItemRestored): ItemRestored => ({ itemId: id(itemId) });
