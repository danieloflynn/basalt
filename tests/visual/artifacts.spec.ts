import { expect, test, type Locator, type Page } from '@playwright/test';
import { onboard } from './helpers';

/**
 * HTML artifacts: .html files in the vault are first-class citizens — they
 * open from the file tree, wikilinks and markdown links into a sandboxed
 * viewer (srcdoc iframe, no same-origin access), and ![[page.html]] embeds
 * render inline in reading view.
 */

const treeRow = (page: Page, name: string) =>
  page.locator('.sidebar').getByRole('button', { name, exact: true });

async function openFileTree(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Open sidebar' }).click();
  await expect(page.locator('.sidebar[data-open]')).toBeVisible();
}

/**
 * Tap inside a freshly mounted sandboxed artifact frame until it reacts.
 * Chromium runs a sandboxed srcdoc frame in its own renderer process, and
 * the browser can start routing pointer input to it a moment AFTER its
 * content is visible: a click in that window lands on the parent page and
 * the frame never sees it (it passes Playwright's actionability checks, so
 * nothing throws). This is the wait for input routing — not a blind retry:
 * each attempt re-checks that the effect hasn't happened yet before tapping
 * again, so a tap the frame DID receive is never repeated.
 */
async function tapInFrame(target: Locator, effect: () => Promise<void>, done: () => Promise<boolean>) {
  await expect(async () => {
    if (!(await done())) await target.click({ timeout: 2000 });
    await effect();
  }).toPass({ timeout: 15_000, intervals: [250] });
}

test.describe('html artifacts', () => {
  test('opens from the file tree; scripts run inside the sandbox', async ({ page }) => {
    await onboard(page);
    await openFileTree(page);
    await treeRow(page, 'Sync Pulse html').click();

    // Viewer chrome: name in the top bar, sandboxed frame below.
    await expect(page.locator('.workspace-top__status')).toHaveText('Sync Pulse');
    const frame = page.frameLocator('.artifact-frame');
    await expect(frame.getByRole('heading', { name: 'Sync Pulse' })).toBeVisible();

    // The artifact's own script is live: the counter increments on tap.
    const pulsed = frame.getByRole('button', { name: 'Pulse 1' });
    await tapInFrame(
      frame.getByRole('button', { name: 'Pulse 0' }),
      () => expect(pulsed).toBeVisible({ timeout: 1000 }),
      async () => (await pulsed.count()) > 0,
    );

    // Reload remounts the frame — the artifact's state resets.
    await page.getByRole('button', { name: 'Reload artifact' }).click();
    await expect(frame.getByRole('button', { name: 'Pulse 0' })).toBeVisible();
  });

  test('a wikilink to an .html file opens the viewer; back returns to the note', async ({
    page,
  }) => {
    await onboard(page);
    await openFileTree(page);
    await treeRow(page, 'Welcome').click();
    await expect(page.getByRole('textbox', { name: 'Note title' })).toBeVisible();

    await page.locator('a.wikilink', { hasText: 'Sync Pulse' }).click();
    await expect(page.locator('.artifact-frame')).toBeVisible();
    await expect(page.locator('.workspace-top__status')).toHaveText('Sync Pulse');

    await page.locator('.bottompill').getByRole('button', { name: 'Back' }).click();
    await expect(page.getByRole('textbox', { name: 'Note title' })).toHaveValue('Welcome');
  });

  test('![[page.html]] renders a sandboxed inline embed with a jump to the viewer', async ({
    page,
  }) => {
    await onboard(page);
    await openFileTree(page);
    await treeRow(page, 'Showcase').click();
    await expect(page.getByRole('textbox', { name: 'Note title' })).toBeVisible();

    const embed = page.locator('.embed--artifact');
    await embed.scrollIntoViewIfNeeded();
    await expect(embed.locator('.embed__title--artifact')).toContainText('Sync Pulse');
    const frame = page.frameLocator('.artifact-frame--embed');
    await expect(frame.getByRole('heading', { name: 'Sync Pulse' })).toBeVisible();

    await embed.getByRole('button', { name: 'Open' }).click();
    await expect(page.locator('.artifact-frame')).toBeVisible();
    await expect(page.locator('.workspace-top__status')).toHaveText('Sync Pulse');
  });

  test('tapping a vault link inside an artifact opens the note in-app', async ({ page }) => {
    await onboard(page);
    await openFileTree(page);
    await treeRow(page, 'Sync Pulse html').click();

    // The artifact's footer has <a href="Welcome.md">; the injected bridge
    // relays the tap out of the sandbox and the app opens the note.
    const noteTitle = page.getByRole('textbox', { name: 'Note title' });
    await tapInFrame(
      page.frameLocator('.artifact-frame').getByRole('link', { name: 'Welcome' }),
      () => expect(noteTitle).toHaveValue('Welcome', { timeout: 1000 }),
      async () => (await noteTitle.count()) > 0,
    );

    // Back returns to the artifact.
    await page.locator('.bottompill').getByRole('button', { name: 'Back' }).click();
    await expect(page.locator('.artifact-frame')).toBeVisible();
  });

  test('artifact links join the graph data: they list as backlinks on the target note', async ({
    page,
  }) => {
    await onboard(page);
    await openFileTree(page);
    await treeRow(page, 'Welcome').click();
    await expect(page.getByRole('textbox', { name: 'Note title' })).toBeVisible();

    // Sync Pulse links here via <a href="Welcome.md"> in its HTML source.
    await page.getByRole('button', { name: 'Note menu' }).click();
    await page.locator('.sheet').getByRole('button', { name: 'Backlinks' }).click();
    await page.locator('.sheet').getByRole('button', { name: /Sync Pulse/ }).click();

    // Tapping the artifact backlink opens the viewer.
    await expect(page.locator('.artifact-frame')).toBeVisible();
    await expect(page.locator('.workspace-top__status')).toHaveText('Sync Pulse');
  });

  test('artifact tabs are labeled by name; tree row highlights the active artifact', async ({
    page,
  }) => {
    await onboard(page);
    await openFileTree(page);
    await treeRow(page, 'Sync Pulse html').click();
    await expect(page.locator('.artifact-frame')).toBeVisible();

    await openFileTree(page);
    await expect(treeRow(page, 'Sync Pulse html')).toHaveClass(/tree-row--active/);
    await treeRow(page, 'Sync Pulse html').click(); // navigating closes the sidebar

    await page.locator('.bottompill').getByRole('button', { name: 'Tabs' }).click();
    await expect(page.getByRole('button', { name: 'Close tab Sync Pulse' })).toBeVisible();
  });
});
