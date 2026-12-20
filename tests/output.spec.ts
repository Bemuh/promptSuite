import { expect, test } from '@playwright/test';
import { defaultTab, downloadText, loadPageWithData, workspace } from './helpers';

test.beforeEach(async ({ page }) => {
	await page.addInitScript(() => {
		Object.defineProperty(navigator, 'clipboard', {
			value: { writeText: async (text: string) => sessionStorage.setItem('copied', text) }
		});
	});
});

for (const first of ['TEXT', 'NAME']) {
	test('pasted values stay literal when ' + first + ' is filled first', async ({ page }) => {
		const template = 'To {{NAME}}. {{TEXT}} {{NAME}} {{SHARED:style}}';
		await loadPageWithData(page, {
			tabs: [defaultTab({ template })],
			sharedStore: { vars: { style: 'Like {{NAME}}' } },
		});
		const order = first === 'TEXT' ? ['TEXT', 'NAME'] : ['NAME', 'TEXT'];
		const raw = 'Preserve {{NAME}}, {{SHARED:style}}, {{TAB:Other}}, [[Error: example]] and $&.';
		for (const field of order) await page.locator('[data-var="' + field + '"]').fill(field === 'TEXT' ? raw : 'Lee');
		const expected = 'To Lee. ' + raw + ' Lee Like {{NAME}}';
		await page.locator('#lang-preview').click();
		await expect(page.locator('.preview-warning')).toHaveCount(0);
		expect(await page.locator('.preview-output').textContent()).toBe(expected);
		await page.keyboard.press('Escape');
		await page.locator('#lang-generate').click();
		expect(await page.evaluate(() => sessionStorage.getItem('copied'))).toBe(expected);
		await page.locator('#cog-action').click();
		expect(await downloadText(page, '#lang-dl-output')).toBe(expected);
	});
}

test('counts assembled Unicode output including repeated and nested values', async ({ page }) => {
	const text = '🌸'.repeat(1000);
	await loadPageWithData(page, {
		tabs: [
			defaultTab({ name: 'A', template: '{{TAB:B}} {{TAB:b}} {{X}}', vars: { X: 'value' } }),
			defaultTab({ id: '2', name: 'B', template: '{{TAB:C}} {{X}}', vars: { X: 'b' } }),
			defaultTab({ id: '3', name: 'C', template: text }),
		],
	});
	await expect(page.locator('#total-pipeline-info')).toHaveText('2011 characters · ~503 tokens');
	await page.locator('[data-var="X"]').fill('abc');
	await expect(page.locator('#total-pipeline-info')).toHaveText('2009 characters · ~503 tokens');
	await page.locator('#lang-generate').click();
	expect(await page.evaluate(() => sessionStorage.getItem('copied'))).toBe(text + ' b ' + text + ' b abc');
});

test('rename updates references in every version, respecting escapes and imported duplicates', async ({ page }) => {
	const template = '{{TAB:Sub}} {{TAB: sub }} {{TAB:Subheading}} \\{{TAB:Sub}} \\\\{{TAB:sub}}';
	await loadPageWithData(page, {
		tabs: [
			{ id: 'a', name: 'Main', versions: [{ template }, { template: '{{TAB:SUB}}' }], vars: { text: '{{TAB:Sub}}' } },
			defaultTab({ id: 'b', name: 'Sub', template: 'ok' }),
			defaultTab({ id: 'c', name: 'sub', template: 'other' }),
		],
	});
	const rename = async (index: number, name: string) => {
		await page.locator('.tab-label').nth(index).press('F2');
		const input = page.locator('.tab-rename-input:visible');
		await input.fill(name);
		await input.press('Enter');
	};
	await rename(2, 'Other');
	expect((await workspace(page)).tabs[0].versions[0].template).toBe(template);
	await rename(1, 'Style');
	const expected = '{{TAB:Style}} {{TAB:Style}} {{TAB:Subheading}} \\{{TAB:Sub}} \\\\{{TAB:Style}}';
	await expect(page.locator('#template')).toHaveValue(expected);
	await page.reload();
	const main = (await workspace(page)).tabs[0];
	expect(main.versions.map(v => v.template)).toEqual([expected, '{{TAB:Style}}']);
	expect(main.vars.text).toBe('{{TAB:Sub}}');
	await page.locator('#rename-flow').click();
	await page.locator('#name-input').fill('style');
	await page.locator('#modal-confirm-btn').click();
	await expect(page.locator('#name-error')).toBeVisible();
});

test('review before copying, allow explicit override and jump to nested errors', async ({ page }) => {
	await loadPageWithData(page, {
		tabs: [
			defaultTab({ name: 'Parent', template: '{{TAB:Child}} {{TAB:Child}}', vars: { X: 'not inherited' } }),
			defaultTab({ id: 'c', name: 'Child', template: 'Hello {{X}} and {{TAB:bad}}' }),
		],
	});
	await expect(page.locator('#review-issues')).toContainText('Empty inputs · 1');
	await expect(page.locator('#review-issues')).toContainText('Link errors · 1');
	await page.keyboard.press('Control+Enter');
	await expect(page.locator('#preview-panel')).toBeVisible();
	expect(await page.evaluate(() => sessionStorage.getItem('copied'))).toBeNull();
	await expect(page.locator('.preview-warning')).toHaveCount(2);
	await expect(page.locator('.preview-output .unresolved')).toHaveCount(2);
	const expected = await page.locator('.preview-output').textContent();
	await page.getByRole('button', { name: 'Copy anyway' }).click();
	expect(await page.evaluate(() => sessionStorage.getItem('copied'))).toBe(expected);
	await page.locator('.preview-warning').first().click();
	await expect(page.locator('#mobile-flow-name')).toHaveText('Child');
	await expect(page.locator('[data-var="X"]')).toBeFocused();
	await page.locator('[data-var="X"]').fill('Ali');
	await page.locator('#review-issues').click();
	await page.locator('.preview-warning').click();
	const editor = page.locator('#template');
	await expect(editor).toBeFocused();
	expect(await editor.evaluate((el: HTMLTextAreaElement) => el.value.slice(el.selectionStart, el.selectionEnd))).toBe('{{TAB:bad}}');
});

test('literal examples from a linked template never become active in a parent', async ({ page }) => {
	await loadPageWithData(page, {
		tabs: [
			defaultTab({ name: 'A', template: '{{TAB:B}} {{X}}', vars: { X: 'Lee' } }),
			{ name: 'B', versions: [{ template: '\\{{X}} \\{{TAB:A}}' }] },
		],
	});
	await expect(page.locator('#ready')).toBeVisible();
	await page.locator('#lang-preview').click();
	await expect(page.locator('.preview-output')).toHaveText('{{X}} {{TAB:A}} Lee');
	await expect(page.locator('.preview-warning')).toHaveCount(0);
});
