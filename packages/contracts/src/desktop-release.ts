import { z } from 'zod';

const file = (extension: string) =>
  z.object({
    name: z
      .string()
      .regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,149}$/)
      .endsWith(extension),
    bytes: z
      .number()
      .int()
      .positive()
      .max(1024 ** 3),
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
  });
export const DesktopManifest = z
  .object({
    name: z.string().trim().min(1).max(60).optional(),
    version: z.string().regex(/^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/),
    windows: file('.exe'),
    apple: file('.dmg'),
    intel: file('.dmg'),
  })
  .refine((data) => data.apple.name !== data.intel.name);

export const DesktopEnvelope = z.object({ payload: z.base64(), signature: z.base64() });
export const DesktopMirror = z.url({ protocol: /^https$/ }).refine((base) => {
  const url = new URL(base);
  return !url.username && !url.password && !url.search && !url.hash;
});
