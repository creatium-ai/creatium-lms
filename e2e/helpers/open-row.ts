import { expect, type Page } from '@playwright/test';

/** Below this width the Atlas look keeps some parts of Progress and Account behind a row. */
const PHONE = 700;

/** Opens such a row when the window has it. Elsewhere the part is in sight already. */
export async function openRow(page: Page, name: string, look = 'atlas'): Promise<void> {
  if (look !== 'atlas' || (page.viewportSize()?.width ?? PHONE) >= PHONE) {
    return;
  }
  const row = page.getByRole('main').getByRole('button', { name, exact: true });
  await expect(row).toBeVisible();
  if ((await row.getAttribute('aria-expanded')) === 'false') {
    await row.click();
  }
  await expect(row).toHaveAttribute('aria-expanded', 'true');
}
