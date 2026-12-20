import { test, expect } from '@playwright/test';
import { defaultTab, downloadText, importConfig, loadPage, loadPageWithData, workspace, workspaceKey } from './helpers';

test.describe('Local modification times', () => {
	test.use({ timezoneId: 'Asia/Kathmandu' });

	test('new versions and inputs store UTC and show the local fractional offset', async ({ page }) => {
		const instant = '2026-12-31T18:15:01.234Z';
		await page.clock.setFixedTime(new Date(instant));
		await loadPage(page);
		await page.locator('#template').fill('Hello {{NAME}} {{SHARED:project}}');
		await page.locator('[data-var="NAME"]').fill('Lee');
		await page.locator('[data-var="SHARED:project"]').fill('Draft');
		const local = 'Modified 01/01/2027 00:00:01 (GMT+5:45)';
		await expect(page.locator('#ts-tpl')).toHaveText('Modified 00:00');
		await expect(page.locator('#ts-tpl')).toHaveAttribute('aria-label', local);
		await expect(page.locator('.var-block .mod-label')).toHaveText([local, local]);
		await page.locator('#new-version').click();
		await page.locator('#modal-confirm-btn').click();
		const data = await workspace(page);
		expect(data.tabs[0].versions.map(v => v.modifiedAt)).toEqual([instant, instant]);
		expect(data.tabs[0].ts.NAME).toBe(instant);
		expect(data.sharedStore.ts.project).toBe(instant);
		await page.locator('#nav-header-action').click();
		const exported = JSON.parse(await downloadText(page, '#lang-export'));
		expect(exported.tabs[0].versions).toEqual(data.tabs[0].versions);
		expect(exported.tabs[0].ts).toEqual(data.tabs[0].ts);
		expect(exported.sharedStore.ts).toEqual(data.sharedStore.ts);
		await page.reload();
		await expect(page.locator('#ts-tpl')).toHaveAttribute('aria-label', local);
		await expect(page.locator('.var-block .mod-label')).toHaveText([local, local]);
	});

	test('legacy timestamps migrate once without changing input text or ambiguous dates', async ({ page }) => {
		const legacy = '31/12/2025 23:00:00 (GMT-5)';
		const invalid = '31/02/2025 10:15:00 (GMT-5)';
		const tabs = [defaultTab({
			template: '{{NAME}} {{SHARED:ctx}}', system: 'Keep this', vars: { NAME: legacy },
			ts: { tpl: legacy, sys: '29/02/2024 23:30:00 (GMT-5)', NAME: legacy, other: invalid },
		})];
		const sharedStore = { vars: { ctx: 'Context' }, ts: { ctx: legacy, old: 'no date' } };
		await loadPageWithData(page, { tabs, sharedStore });
		const migrated = await workspace(page);
		const instant = '2026-01-01T04:00:00.000Z';
		expect(migrated.tabs[0].versions.map(v => v.modifiedAt)).toEqual([instant, '2024-03-01T04:30:00.000Z']);
		expect(migrated.tabs[0].ts).toEqual({ NAME: instant, other: invalid });
		expect(migrated.sharedStore.ts).toEqual({ ctx: instant, old: 'no date' });
		expect(migrated.tabs[0].vars.NAME).toBe(legacy);
		expect(await page.evaluate(() => localStorage.getItem('modular_flows_v12'))).toBe(JSON.stringify(tabs));
		await page.reload();
		expect(await workspace(page)).toEqual(migrated);
	});

	test('existing versioned storage and JSON imports use the same migration', async ({ page }) => {
		await loadPage(page);
		const record = await workspace(page);
		const stamp = '20/12/2026 09:47:24 (GMT-5)';
		record.tabs[0].versions[0].modifiedAt = stamp;
		record.tabs[0].ts.NAME = stamp;
		record.sharedStore.ts.ctx = stamp;
		await page.evaluate(({ key, record }) => localStorage.setItem(key, JSON.stringify(record)), { key: workspaceKey, record });
		await page.reload();
		const converted = await workspace(page);
		const instant = '2026-12-20T14:47:24.000Z';
		expect(converted.tabs[0].versions[0].modifiedAt).toBe(instant);
		expect(converted.tabs[0].ts.NAME).toBe(instant);
		expect(converted.sharedStore.ts.ctx).toBe(instant);
		await expect(page.locator('#ts-tpl')).toHaveText('Modified 20:32');
		await page.locator('#template').fill('Different text');
		await importConfig(page, record);
		await page.locator('#modal-confirm-btn').click();
		expect(await workspace(page)).toEqual(converted);
	});
});

test.describe('Daylight saving time', () => {
	test.use({ timezoneId: 'America/New_York' });

	test('the same local hour has different offsets on opposite sides of the clock change', async ({ page }) => {
		await loadPageWithData(page, {
			tabs: [defaultTab({
				template: '{{A}} {{SHARED:B}}',
				ts: { tpl: '2026-11-01T05:30:00.000Z', A: '2026-11-01T06:30:00.000Z' },
			})],
			sharedStore: { ts: { B: '2026-11-01T05:30:00.000Z' } },
		});
		const before = 'Modified 01/11/2026 01:30:00 (GMT-4)';
		const after = 'Modified 01/11/2026 01:30:00 (GMT-5)';
		await expect(page.locator('#ts-tpl')).toHaveAttribute('aria-label', before);
		await expect(page.locator('.shared-var-block .mod-label')).toHaveText(before);
		await expect(page.locator('.dynamic-var-block .mod-label')).toHaveText(after);
	});
});
