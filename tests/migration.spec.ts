import { test, expect } from '@playwright/test';
import { defaultTab, downloadText, importConfig, loadPage, loadPageWithData, workspace, workspaceKey } from './helpers';

test.describe('Workspace migration', () => {
	test('preserves enabled output, literal examples, timestamps, links and untouched v12 data', async ({ page }) => {
		const tabs = [
			defaultTab({ id: 'a', name: 'Sub', template: 'linked' }),
			defaultTab({
				id: 'b', name: 'Main', useSystem: true,
				system: 'Rules {{NAME}} {{SHARED:c}} {{TAB:Sub}}\n  Keep \\{{NAME}}.  ',
				template: '  Hello \\{{NAME}} {{SHARED:c}} {{TAB:Sub}}\n',
				vars: { NAME: 'Sky', hidden: 'keep' }, ts: { tpl: 'yesterday', sys: 'before', NAME: 'today' },
				collapsedStates: { 'system-wrapper': true, 'template-wrapper': false },
			}),
		];
		const sharedStore = { vars: { c: 'context' }, ts: { c: 'modified' } };
		await loadPageWithData(page, { tabs, activeTabId: 'b', sharedStore });
		const data = await workspace(page);
		expect(data).toMatchObject({ schemaVersion: 13, activeTabId: 'b', sharedStore });
		for (const flow of data.tabs) {
			expect(flow.versions).toHaveLength(1);
			expect(flow.activeVersionId).toBe(flow.versions[0].id);
			expect(flow).not.toHaveProperty('template');
			expect(flow).not.toHaveProperty('system');
			expect(flow).not.toHaveProperty('useSystem');
			expect(flow).not.toHaveProperty('collapsedStates');
		}
		expect(data.tabs[1].vars).toEqual(tabs[1].vars);
		expect(data.tabs[1].ts).toEqual({ NAME: 'today' });
		expect(data.tabs[1].versions[0].modifiedAt).toBe('yesterday');
		await expect(page.locator('#systemPrompt, #system-check, #system-wrapper, #lang-copy-sys')).toHaveCount(0);
		await expect(page.locator('.dynamic-input')).toHaveCount(2);
		await page.locator('#lang-preview').click();
		const expected = 'SYSTEM:\n' + tabs[1].system + '\n\nUSER:\n  Hello \\Sky context linked\n';
		expect(await page.locator('.preview-output').textContent()).toBe(expected);
		await expect(page.locator('.preview-warning')).toHaveCount(0);
		await page.reload();
		expect(await workspace(page)).toEqual(data);
		expect(await page.evaluate(() => localStorage.getItem('modular_flows_v12'))).toBe(JSON.stringify(tabs));
		expect(await page.evaluate(() => localStorage.getItem('modular_shared_v12'))).toBe(JSON.stringify(sharedStore));
	});

	test('inactive instructions are recovered exactly once and remain inactive', async ({ page }) => {
		const source = defaultTab({ template: 'Body', system: 'Keep {{EXAMPLE}}', useSystem: false });
		await loadPageWithData(page, { tabs: [source] });
		await expect(page.locator('#template')).toHaveValue('Body');
		await expect(page.locator('#version-select option')).toHaveCount(2);
		await page.locator('#version-select').selectOption({ index: 1 });
		await expect(page.locator('.dynamic-input')).toHaveCount(0);
		await page.locator('#lang-preview').click();
		expect(await page.locator('.preview-output').textContent()).toBe('SYSTEM:\nKeep {{EXAMPLE}}\n\nUSER:\nBody');
		await page.reload();
		await expect(page.locator('#version-select option')).toHaveCount(2);
		await expect(page.locator('#version-select option:checked')).toHaveText('Recovered instructions');
	});

	test('missing fields and conflicting IDs normalize once without merging prompts', async ({ page }) => {
		await loadPageWithData(page, {
			activeTabId: 'missing',
			tabs: [
				{ id: 'a', name: 'Minimal' },
				{ id: 'a', name: 'B', useSystem: true, template: 'Test' },
				{ name: 'C', template: 'Another' },
			],
		});
		const data = await workspace(page);
		expect(data.activeTabId).toBe('a');
		expect(new Set(data.tabs.map(tab => tab.id)).size).toBe(3);
		expect(data.tabs[0].versions[0].template).toBe('');
		expect(data.tabs[1].versions[0].template).toBe('SYSTEM:\n\n\nUSER:\nTest');
		await page.reload();
		expect(await workspace(page)).toEqual(data);
	});

	test('configuration round trip keeps every version and exposes the active template to older readers', async ({ page }) => {
		await loadPageWithData(page, {
			tabs: [defaultTab({ name: 'One' }), defaultTab({ id: 't2', name: 'Two', system: 'unused', template: 'original' })],
			activeTabId: 't2', sharedStore: { vars: { topic: 'tea' }, ts: {} },
		});
		await page.locator('#version-select').selectOption({ index: 1 });
		await page.locator('#template').fill('Newest {{SHARED:topic}}');
		await page.locator('#nav-header-action').click();
		const exported = JSON.parse(await downloadText(page, '#lang-export'));
		const before = await workspace(page);
		expect(exported.tabs[1].template).toBe('Newest {{SHARED:topic}}');
		expect(exported.tabs[1].versions).toHaveLength(2);
		expect(exported.tabs[1]).not.toHaveProperty('system');
		expect(exported.tabs[1]).not.toHaveProperty('useSystem');
		await page.locator('#add-tab-action').click();
		await importConfig(page, exported);
		await page.locator('#modal-cancel-btn').click();
		expect((await workspace(page)).tabs).toHaveLength(3);
		await importConfig(page, exported);
		await page.locator('#modal-confirm-btn').click();
		await page.reload();
		expect(await workspace(page)).toEqual(before);
		await expect(page.locator('#template')).toHaveValue('Newest {{SHARED:topic}}');
	});

	test('corrupt records remain downloadable and are never replaced on startup', async ({ page }) => {
		await loadPage(page);
		await page.evaluate(key => {
			localStorage.setItem(key, '{bad');
			localStorage.setItem('modular_flows_v12', '[{"template":"stale"}]');
		}, workspaceKey);
		await page.reload();
		await expect(page.locator('#recovery')).toBeVisible();
		const raw = JSON.parse(await downloadText(page, '#recover-backup'));
		expect(raw[workspaceKey]).toBe('{bad');
		await page.reload();
		expect(await page.evaluate(key => localStorage.getItem(key), workspaceKey)).toBe('{bad');
		await importConfig(page, [{ template: 'restored' }]);
		await page.locator('#modal-confirm-btn').click();
		await expect(page.locator('#template')).toHaveValue('restored');
	});

	test('a malformed version rejects the entire import', async ({ page }) => {
		await loadPage(page);
		const before = await workspace(page);
		await importConfig(page, { tabs: [defaultTab(), { name: 'Bad', versions: [{ template: 12 }] }] });
		await expect(page.locator('.toast')).toContainText('Invalid');
		expect(await workspace(page)).toEqual(before);
	});

	test('failed initial save keeps v12 intact and the session exportable', async ({ page }) => {
		await page.addInitScript(key => {
			const setItem = Storage.prototype.setItem;
			Storage.prototype.setItem = function (name, value) {
				if (name === key) throw new DOMException('Full', 'QuotaExceededError');
				setItem.call(this, name, value);
			};
		}, workspaceKey);
		const tabs = [defaultTab({ template: 'Important' })];
		await loadPageWithData(page, { tabs });
		await expect(page.locator('#save-warning')).toBeVisible();
		await expect(page.locator('#template')).toHaveValue('Important');
		expect(await workspace(page)).toBeNull();
		expect(await page.evaluate(() => localStorage.getItem('modular_flows_v12'))).toBe(JSON.stringify(tabs));
		const copy = JSON.parse(await downloadText(page, '#backup'));
		expect(copy.tabs[0].versions[0].template).toBe('Important');
	});

	test('write failure during import leaves the current workspace in place', async ({ page }) => {
		await loadPage(page);
		const before = await workspace(page);
		await page.evaluate(() => {
			Storage.prototype.setItem = () => { throw new DOMException('Full', 'QuotaExceededError'); };
		});
		await importConfig(page, [{ template: 'incoming' }]);
		await page.locator('#modal-confirm-btn').click();
		await expect(page.locator('.toast')).toContainText('unchanged');
		expect(await workspace(page)).toEqual(before);
		await expect(page.locator('#template')).toHaveValue(before.tabs[0].versions[0].template);
	});

	test('a failed read-back rolls the import back to the verified record', async ({ page }) => {
		await loadPage(page);
		const before = await workspace(page);
		await page.evaluate(key => {
			const set = Storage.prototype.setItem;
			Storage.prototype.setItem = function (name, value) {
				if (name === key) {
					Storage.prototype.setItem = set;
					set.call(this, name, 'incomplete');
				} else set.call(this, name, value);
			};
		}, workspaceKey);
		await importConfig(page, [{ name: 'Replacement', template: 'incoming' }]);
		await page.locator('#modal-confirm-btn').click();
		await expect(page.locator('.toast')).toContainText('unchanged');
		await page.reload();
		expect(await workspace(page)).toEqual(before);
	});

	test('an explicit reset removes both generations without reviving old data', async ({ page }) => {
		await loadPageWithData(page, {
			tabs: [defaultTab({ template: 'legacy', system: 'private' })],
			sharedStore: { vars: { old: 'shared' } }, activeTabId: 't1', theme: 'light',
		});
		await page.locator('#nav-header-action').click();
		await page.locator('#lang-clear-storage').click();
		await page.locator('#modal-confirm-btn').click();
		await expect(page.locator('#template')).toHaveValue('{{VP_SPEC}}\n{{LAST_RES}}');
		expect(await page.evaluate(() => Object.keys(localStorage).filter(key => key.endsWith('_v12')))).toEqual([]);
		expect((await workspace(page)).tabs[0].versions).toHaveLength(1);
		await page.reload();
		await expect(page.locator('#version-select option')).toHaveCount(1);
	});
});
