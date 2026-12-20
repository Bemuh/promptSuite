import { expect, Page, test } from '@playwright/test';
import { defaultTab, downloadText, importConfig, loadPage, loadPageWithData, workspace, workspaceKey } from './helpers';

const snapshotKey = 'modular_backups_v1';

async function openBackups(page: Page) {
	await page.locator('#nav-header-action').click();
	await page.locator('#backups').click();
	await expect(page.locator('#backups-panel')).toBeVisible();
}

test('two tabs protect saved edits and the conflicting copy stays recoverable', async ({ page, context }) => {
	await loadPage(page);
	const other = await context.newPage();
	await other.goto(page.url());
	await page.locator('#template').fill('First tab saved');
	await page.locator('#lang-preview').click();
	await expect(other.locator('#save-warning')).toContainText('Another tab');
	await other.locator('#template').fill('Second tab edits');
	await other.locator('#add-tab-action').click();
	await expect(other.locator('#save-state')).toHaveAttribute('data-state', 'conflict');
	expect((await workspace(page)).tabs[0].versions[0].template).toBe('First tab saved');
	const copy = JSON.parse(await downloadText(other, '#backup'));
	expect(copy.tabs[0].template).toBe('Second tab edits');
	await other.locator('#load-latest').click();
	await other.locator('#modal-confirm-btn').click();
	await expect(other.locator('#template')).toHaveValue('First tab saved');
	await openBackups(other);
	const snapshot = other.locator('.snapshot-row').filter({ hasText: 'Conflicting edits' });
	await expect(snapshot).toHaveCount(1);
	await snapshot.getByText('Restore').click();
	await other.locator('#modal-confirm-btn').click();
	expect((await workspace(other)).tabs[0].versions[0].template).toBe('Second tab edits');
});

test('compare the stored copy at write time even without a storage event', async ({ page }) => {
	await loadPage(page);
	await page.evaluate(key => {
		const data = JSON.parse(localStorage.getItem(key)!);
		data.tabs[0].versions[0].template = 'Different';
		localStorage.setItem(key, JSON.stringify(data));
	}, workspaceKey);
	await page.locator('#add-tab-action').click();
	await expect(page.locator('#save-warning')).toContainText('Another tab');
	expect((await workspace(page)).tabs[0].versions[0].template).toBe('Different');
	await importConfig(page, [{ template: 'Incoming' }]);
	await page.locator('#modal-confirm-btn').click();
	expect((await workspace(page)).tabs[0].versions[0].template).toBe('Different');
});

test('recover a previous edit after reload, cancel a restore and back up the replaced workspace', async ({ page }) => {
	await loadPageWithData(page, {
		tabs: [defaultTab({ name: 'Notes', template: 'Draft {{A}}', vars: { A: 'value' }, system: 'private' })],
		sharedStore: { vars: { name: 'shared' } },
	});
	const original = await workspace(page);
	await page.locator('#template').fill('Final');
	await page.reload();
	await openBackups(page);
	const row = page.locator('.snapshot-row').first();
	await expect(row).toContainText('Automatic');
	const exported = JSON.parse(await downloadText(page, '.download-snapshot'));
	expect(exported.tabs[0].template).toBe('Draft {{A}}');
	expect(exported.tabs[0].versions).toEqual(original.tabs[0].versions);
	await row.getByText('Restore').click();
	await page.locator('#modal-cancel-btn').click();
	await expect(page.locator('#template')).toHaveValue('Final');
	await openBackups(page);
	await row.getByText('Restore').click();
	await page.locator('#modal-confirm-btn').click();
	await expect(page.locator('#template')).toHaveValue('Draft {{A}}');
	expect(await workspace(page)).toEqual(original);
	await openBackups(page);
	await expect(row).toContainText('Before restore');
});

test('keep the immediately preceding draft during a burst of edits', async ({ page }) => {
	await loadPageWithData(page, { tabs: [defaultTab({ template: 'Starting point' })] });
	for (const text of ['First', 'Keep this one', 'Accidental replacement']) {
		await page.locator('#template').fill(text);
		await page.locator('#lang-preview').click();
		await page.keyboard.press('Escape');
	}
	await page.reload();
	await openBackups(page);
	const rows = page.locator('.snapshot-row');
	await expect(rows).toHaveCount(2);
	await rows.first().getByText('Restore').click();
	await page.locator('#modal-confirm-btn').click();
	await expect(page.locator('#template')).toHaveValue('Keep this one');
});

test('recover from a corrupt workspace with a local snapshot', async ({ page }) => {
	await loadPageWithData(page, { tabs: [defaultTab({ template: 'Saved draft' })] });
	await openBackups(page);
	await page.getByRole('button', { name: 'Save snapshot' }).click();
	await page.evaluate(key => localStorage.setItem(key, 'invalid'), workspaceKey);
	await page.reload();
	await expect(page.locator('#recovery')).toBeVisible();
	await page.locator('#recover-snapshots').click();
	await page.locator('.snapshot-row').getByText('Restore').click();
	await page.locator('#modal-confirm-btn').click();
	await page.reload();
	await expect(page.locator('#template')).toHaveValue('Saved draft');
});

test('undo version and flow deletions and restore pre-import data', async ({ page }) => {
	await loadPageWithData(page, {
		tabs: [defaultTab({ name: 'A', template: 'First', system: 'Rules' }), defaultTab({ name: 'B', id: 'b' })],
	});
	const original = await workspace(page);
	await page.locator('#delete-version').click();
	await page.locator('#modal-confirm-btn').click();
	await page.locator('.toast-undo').click();
	expect(await workspace(page)).toEqual(original);
	await page.locator('.tab').last().hover();
	await page.locator('.tab .delete').last().click();
	await page.locator('#modal-confirm-btn').click();
	await page.locator('.toast-undo').click();
	expect(await workspace(page)).toEqual(original);
	await importConfig(page, [{ template: 'Replacement' }]);
	await page.locator('#modal-confirm-btn').click();
	await openBackups(page);
	const row = page.locator('.snapshot-row').first();
	await expect(row).toContainText('Before import');
	await row.getByText('Restore').click();
	await page.locator('#modal-confirm-btn').click();
	expect(await workspace(page)).toEqual(original);
});

test('limit history, omit values from a template export and clear history on reset', async ({ page }) => {
	await loadPageWithData(page, {
		tabs: [defaultTab({ template: 'Hello {{NAME}}', vars: { NAME: 'private name', hidden: 'private note' } })],
		sharedStore: { vars: { NAME: 'private shared' } },
	});
	await openBackups(page);
	const before = await workspace(page);
	const clean = JSON.parse(await downloadText(page, '#backups-panel .backup-actions button:last-child'));
	expect(JSON.stringify(clean)).not.toContain('private');
	expect(clean.tabs[0].template).toBe('Hello {{NAME}}');
	expect(await workspace(page)).toEqual(before);
	for (let i = 0; i < 7; i++) await page.getByRole('button', { name: 'Save snapshot' }).click();
	await expect(page.locator('.snapshot-row')).toHaveCount(5);
	await page.keyboard.press('Escape');
	await page.locator('#nav-header-action').click();
	await page.locator('#lang-clear-storage').click();
	await page.locator('#modal-confirm-btn').click();
	await expect(page.locator('#template')).toHaveValue('{{VP_SPEC}}\n{{LAST_RES}}');
	expect(await page.evaluate(key => localStorage.getItem(key), snapshotKey)).toBeNull();
});

test('snapshot quota failure keeps live edits saved', async ({ page }) => {
	await loadPage(page);
	await page.evaluate(key => {
		const write = Storage.prototype.setItem;
		Storage.prototype.setItem = function (name, value) {
			if (name === key) throw new DOMException('Full', 'QuotaExceededError');
			write.call(this, name, value);
		};
	}, snapshotKey);
	await page.locator('#template').fill('Latest');
	await page.locator('#lang-generate').click();
	await expect(page.locator('#save-state')).toHaveAttribute('data-state', 'saved');
	await expect(page.getByText(/Could not keep a local snapshot/)).toBeVisible();
	expect((await workspace(page)).tabs[0].versions[0].template).toBe('Latest');
});
