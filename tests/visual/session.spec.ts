import { expect, test, type Page } from '@playwright/test';
import { onboard } from './helpers';

/**
 * Reading comfort + continuity:
 *  - the workspace session (open tabs) is restored per vault,
 *  - reading ⇄ editing keeps the line you were on at the top of the screen,
 *  - the editor body uses the note text font (code stays mono), and the
 *    Settings → Text font choice drives both reading view and editor.
 */

const title = (page: Page) => page.getByRole('textbox', { name: 'Note title' });

async function openFromTree(page: Page, name: string): Promise<void> {
  if ((await page.locator('.sidebar[data-open]').count()) === 0) {
    await page.getByRole('button', { name: 'Open sidebar' }).click();
  }
  await expect(page.locator('.sidebar[data-open]')).toBeVisible();
  await page.locator('.sidebar').getByRole('button', { name, exact: true }).click();
  await expect(title(page)).toHaveValue(name);
}

async function openSettings(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Open sidebar' }).click();
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByText('Sync').first().waitFor();
}

/** Offset (px) of the element from the top edge of its scroller. */
async function offsetInScroller(page: Page, selector: string, scrollerSel: string, text: string) {
  return page.evaluate(
    ({ selector, scrollerSel, text }) => {
      const scroller = document.querySelector(scrollerSel)!;
      const el = [...scroller.querySelectorAll(selector)].find((e) => e.textContent?.trim() === text)!;
      return el.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
    },
    { selector, scrollerSel, text },
  );
}

/** Scroll the scroller so the matching element sits at its top edge. */
async function scrollToTop(page: Page, selector: string, scrollerSel: string, text: string) {
  await page.evaluate(
    ({ selector, scrollerSel, text }) => {
      const scroller = document.querySelector(scrollerSel)!;
      const el = [...scroller.querySelectorAll(selector)].find((e) => e.textContent?.trim() === text)!;
      scroller.scrollTop += el.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
    },
    { selector, scrollerSel, text },
  );
}

const READER = '.screen .scroll';
const EDITOR = '.cm-scroller';

test('reading ⇄ editing keeps the current section at the top of the screen', async ({ page }) => {
  await onboard(page);
  await openFromTree(page, 'Showcase');

  // Reading: put "Diagrams" at the top, then switch to the editor.
  await page.getByRole('heading', { name: 'Diagrams' }).waitFor();
  await scrollToTop(page, 'h2', READER, 'Diagrams');
  await page.getByRole('button', { name: 'Edit note' }).click();
  const diagramsLine = page.locator('.cm-line', { hasText: /^Diagrams$/ });
  await expect(diagramsLine).toBeVisible();
  await expect
    .poll(() => offsetInScroller(page, '.cm-line', EDITOR, 'Diagrams'))
    .toBeLessThan(40); // at the top, not at the start of the note

  // Editor: put "Math" at the top, then back to reading. CodeMirror only
  // renders lines near the viewport, so bring the start of the note in first.
  await page.locator(EDITOR).evaluate((el) => (el.scrollTop = 0));
  await expect(page.locator('.cm-line', { hasText: /^Math$/ })).toBeVisible();
  await scrollToTop(page, '.cm-line', EDITOR, 'Math');
  await page.getByRole('button', { name: 'Reading view' }).click();
  await page.getByRole('heading', { name: 'Math' }).waitFor();
  // Mermaid renders asynchronously below; the restored spot must hold.
  await page.waitForTimeout(600);
  const mathTop = await offsetInScroller(page, 'h2', READER, 'Math');
  expect(Math.abs(mathTop)).toBeLessThan(8);
});

test('opening a different note still starts at the top', async ({ page }) => {
  await onboard(page);
  await openFromTree(page, 'Showcase');
  await page.getByRole('heading', { name: 'Diagrams' }).waitFor();
  await scrollToTop(page, 'h2', READER, 'Diagrams');
  await openFromTree(page, 'Welcome');
  await page.getByRole('button', { name: 'Edit note' }).click();
  await expect(page.locator('.cm-content')).toBeVisible();
  expect(await page.locator(EDITOR).evaluate((el) => el.scrollTop)).toBe(0);
});

test('editor body uses the text font; code, tables and list markers stay mono', async ({ page }) => {
  await onboard(page);
  await openFromTree(page, 'Showcase');
  await page.getByRole('button', { name: 'Edit note' }).click();
  await expect(page.locator('.cm-content')).toBeVisible();

  const fontOf = (sel: string) =>
    page.locator(sel).first().evaluate((el) => getComputedStyle(el).fontFamily);
  expect(await fontOf('.cm-line:not(.cm-mono-line)')).toMatch(/Inter/);
  expect(await fontOf('.cm-mono-line')).toMatch(/JetBrains Mono/); // the mermaid fence

  // List lines: proportional text, mono prefix, hanging indent sized in em.
  await openFromTree(page, 'Reading List');
  await expect(page.locator('.cm-lp-list').first()).toBeVisible();
  expect(await fontOf('.cm-lp-listprefix')).toMatch(/JetBrains Mono/);
  const style = (await page.locator('.cm-lp-list').first().getAttribute('style')) ?? '';
  expect(style).toMatch(/padding-left:\s*calc\([^)]*[\d.]+em[^)]*\)/); // em, not ch
  expect(style).toMatch(/text-indent:\s*-[\d.]+em/);
});

test('Settings → Text font switches reading view and editor together', async ({ page }) => {
  await onboard(page);
  await openSettings(page);
  await page.getByRole('button', { name: 'Serif', exact: true }).click();
  await page.getByRole('button', { name: 'Back' }).first().click();

  await openFromTree(page, 'Showcase');
  expect(await page.locator('.md').first().evaluate((el) => getComputedStyle(el).fontFamily)).toMatch(
    /Fraunces/,
  );
  await page.getByRole('button', { name: 'Edit note' }).click();
  await expect(page.locator('.cm-content')).toBeVisible();
  expect(
    await page
      .locator('.cm-line:not(.cm-mono-line)')
      .first()
      .evaluate((el) => getComputedStyle(el).fontFamily),
  ).toMatch(/Fraunces/);
});

test('each vault reopens the notes it had open (session restore on vault switch)', async ({ page }) => {
  await onboard(page);
  await openFromTree(page, 'Showcase');
  // Peeking at Settings must not drop the note from the saved session.
  await openSettings(page);

  // Add (and switch to) a second vault: it starts with an empty workspace.
  await page.getByRole('button', { name: /Add vault/ }).click();
  await page.locator('input').first().fill('danieloflynn/second');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'main' }).click();
  await expect(page.getByText('No note is open')).toBeVisible();

  // Back to the first vault via the vault menu: Showcase is open again.
  await page.getByRole('button', { name: 'Open sidebar' }).click();
  await page.locator('.vaultbar__title').click();
  await page.locator('.vault-menu__item').first().click();
  await expect(title(page)).toHaveValue('Showcase');
});
