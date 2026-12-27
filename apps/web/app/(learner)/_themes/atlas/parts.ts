'use client';

import * as progress from '../_shared/Analytics';
import * as progressLoading from '../_shared/AnalyticsLoading';
import { withLook } from '../_shared/look';
import { LOOK } from './look';

/** The shared parts that look different from Paper's. */
export const Analytics = withLook(LOOK, progress.Analytics);
export const AnalyticsLoading = withLook(LOOK, progressLoading.AnalyticsLoading);
