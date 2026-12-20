import { test, expect, Page } from '@playwright/test';
import { defaultTab, downloadText, loadPage, loadPageWithData, workspace } from './helpers';

async function createVersion(page: Page, name: string) {
	await page.locator('#new-version').click();
	await expect(page.locator('#name-input')).toBeFocused();
	await page.locator('#name-input').fill(name);
	await page.locator('#name-input').press('Enter');
	await expect(page.locator('#version-select option:checked')).toHaveText(name);
}

test.describe('Template versions', () => {
	test('copies unsaved edits, switches independently and keeps flow-local values', async ({ page }) => {
		await loadPageWithData(page, {
			tabs: [defaultTab({ template: 'Hi {{X}}', vars: { X: 'Z', old: 'keep' } })],
		});
		const text = page.locator('#template');
		const versions = page.locator('#version-select');
		const initial = await versions.inputValue();
		await text.fill('First {{X}}');
		await createVersion(page, 'Short');
		await expect(text).toHaveValue('First {{X}}');
		const second = await versions.inputValue();
		expect(second).not.toBe(initial);

		await text.fill('Second {{X}} {{Y}}');
		await page.locator('[data-var="Y"]').fill('other');
		await page.locator('[data-var="X"]').fill('same');
		await versions.selectOption(initial);
		await expect(text).toHaveValue('First {{X}}');
		await expect(page.locator('.dynamic-input')).toHaveCount(1);
		await expect(page.locator('[data-var="X"]')).toHaveValue('same');
		await versions.selectOption(second);
		await page.reload();
		await expect(versions).toHaveValue(second);
		await expect(text).toHaveValue('Second {{X}} {{Y}}');
		await expect(page.locator('[data-var="Y"]')).toHaveValue('other');
		const flow = (await workspace(page)).tabs[0];
		expect(flow.vars).toEqual({ X: 'same', Y: 'other', old: 'keep' });
		expect(flow.versions.map(v => v.template)).toEqual(['First {{X}}', 'Second {{X}} {{Y}}']);
	});

	test('validates names, supports cancellation and never deletes the last version', async ({ page }) => {
		await loadPage(page);
		await expect(page.locator('#delete-version')).toBeDisabled();
		await createVersion(page, 'One');
		const id = await page.locator('#version-select').inputValue();
		await page.locator('#rename-version').click();
		const input = page.locator('#name-input');
		for (const name of ['  ', '  version 1 ']) {
			await input.fill(name);
			await input.press('Enter');
			await expect(page.locator('#name-error')).not.toBeEmpty();
			await expect(input).toBeFocused();
		}
		await input.fill('  A <draft> & "copy"  ');
		await input.press('Enter');
		await expect(page.locator('#version-select option:checked')).toHaveText('A <draft> & "copy"');
		await expect(page.locator('#version-select')).toHaveValue(id);
		await page.reload();
		await page.locator('#delete-version').click();
		await expect(page.locator('#modal-text')).toContainText('A <draft> & "copy"');
		await expect(page.locator('#modal-cancel-btn')).toBeFocused();
		await page.keyboard.press('Escape');
		await expect(page.locator('#delete-version')).toBeFocused();
		await expect(page.locator('#version-select option')).toHaveCount(2);
		await page.locator('#delete-version').click();
		await page.locator('#modal-confirm-btn').click();
		await page.reload();
		await expect(page.locator('#delete-version')).toBeDisabled();
		await expect(page.locator('#version-select option')).toHaveText(['Version 1']);
	});

	test('deletion selects the preceding version and preserves remaining content', async ({ page }) => {
		await loadPage(page);
		await createVersion(page, 'Middle');
		await page.locator('#template').fill('Middle text');
		await createVersion(page, 'Last');
		await page.locator('#template').fill('Last text');
		await page.locator('#delete-version').click();
		await page.locator('#modal-confirm-btn').click();
		await expect(page.locator('#version-select option:checked')).toHaveText('Middle');
		await expect(page.locator('#template')).toHaveValue('Middle text');
	});

	test('duplicate flows get independent version IDs, templates, selection and input values', async ({ page }) => {
		await loadPageWithData(page, { tabs: [defaultTab({ template: 'A {{X}}', vars: { X: 'value' } })] });
		await createVersion(page, 'B');
		await page.locator('#template').fill('B {{X}}');
		await page.locator('.duplicate').click();
		const [source, copy] = (await workspace(page)).tabs;
		expect(copy.id).not.toBe(source.id);
		expect(copy.versions.map(v => v.template)).toEqual(['A {{X}}', 'B {{X}}']);
		expect(copy.activeVersionId).toBe(copy.versions[1].id);
		expect(new Set([...source.versions, ...copy.versions].map(v => v.id)).size).toBe(4);
		await page.locator('#template').fill('Edited {{X}}');
		await page.locator('[data-var="X"]').fill('changed');
		await page.locator('#version-select').selectOption({ index: 0 });
		await page.locator('.tab-label').first().click();
		await expect(page.locator('#template')).toHaveValue('B {{X}}');
		await expect(page.locator('[data-var="X"]')).toHaveValue('value');
		await page.reload();
		expect((await workspace(page)).tabs[0]).toEqual(source);
	});

	test('linked flows use active versions for preview, clipboard and downloads', async ({ page }) => {
		await page.addInitScript(() => {
			Object.defineProperty(navigator, 'clipboard', {
				value: { writeText: async (text: string) => { sessionStorage.setItem('copied', text); } },
			});
		});
		await loadPageWithData(page, {
			tabs: [
				defaultTab({ name: 'Linked', template: 'old' }),
				defaultTab({ name: 'Parent', id: 't2', template: 'Result: {{TAB:linked}}' }),
			],
			sharedStore: { vars: { name: 'Lee' }, ts: {} },
		});
		await createVersion(page, 'New');
		await page.locator('#template').fill('New {{SHARED:name}}');
		await page.locator('#cog-action').click();
		expect(await downloadText(page, '#lang-md')).toBe('New {{SHARED:name}}');
		await page.locator('.tab-label').last().click();
		await page.locator('#lang-generate').click();
		expect(await page.evaluate(() => sessionStorage.getItem('copied'))).toBe('Result: New Lee');
		await page.locator('#cog-action').click();
		expect(await downloadText(page, '#lang-dl-output')).toBe('Result: New Lee');
		await page.locator('#lang-preview').click();
		await expect(page.locator('.preview-output')).toHaveText('Result: New Lee');
		await page.keyboard.press('Escape');
		await page.locator('.tab-label').first().click();
		await page.locator('#version-select').selectOption({ index: 0 });
		await page.locator('.tab-label').last().click();
		await page.locator('#lang-preview').click();
		await expect(page.locator('.preview-output')).toHaveText('Result: old');
	});

	test('immediate reload persists the last keystroke and keyboard indentation', async ({ page }) => {
		await loadPage(page);
		const text = page.locator('#template');
		await text.fill('  line');
		await text.press('End');
		await text.press('Enter');
		await text.press('Tab');
		await page.reload();
		await expect(text).toHaveValue('  line\n  \t');
		await text.fill('reload before debounce');
		await page.reload();
		await expect(text).toHaveValue('reload before debounce');
	});

	test('direct output always belongs to the selected flow even with duplicate names', async ({ page }) => {
		await loadPageWithData(page, {
			tabs: [defaultTab({ template: 'old' }), defaultTab({ id: 't2', template: 'second' })],
			activeTabId: 't2',
		});
		await page.locator('#lang-preview').click();
		await expect(page.locator('.preview-output')).toHaveText('second');
	});
});
