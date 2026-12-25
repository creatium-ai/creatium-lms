'use client';

import { createContext } from 'react';
import type { EntryBrand } from '../../admin/_entry/BrandName';

/** Whose name, logo, colors and photo every state of the page is drawn in. */
export const InviteBrand = createContext<EntryBrand>({ name: '', picture: null });
