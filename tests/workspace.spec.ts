import { test, expect } from '@playwright/test';
import { defaultTab, loadPage, loadPageWithData, workspace } from './helpers';

test.describe('Workspace layout and keyboard behavior', () => {
	test('the heading and version controls share one row above the editor', async ({ page }) => {
		await loadPageWithData(page, {
			tabs: [defaultTab({ template: 'Draft', ts: { tpl: '20/12/2026 09:47:24 (GMT-5)' } })],
		});
		for (const width of [1440, 1280, 768, 390, 320]) {
			await page.setViewportSize({ width, height: 800 });
			const bar = page.locator('.template-panel .panel-head');
			await expect(bar).toHaveCount(1);
			const bounds = (await bar.boundingBox())!;
			for (const id of ['template-heading', 'version-select', 'new-version', 'rename-version', 'delete-version']) {
				const control = (await bar.locator('#' + id).boundingBox())!;
				expect(Math.abs(control.y + control.height / 2 - bounds.y - bounds.height / 2)).toBeLessThan(2);
				expect(control.x + control.width).toBeLessThanOrEqual(bounds.x + bounds.width);
			}
			const editor = (await page.locator('#template').boundingBox())!;
			expect(editor.y).toBeCloseTo(bounds.y + bounds.height, 0);
		}
	});

	test('variables sit left of the wider template and stack below it on narrow screens', async ({ page }) => {
		await page.setViewportSize({ width: 1440, height: 900 });
		await loadPage(page);
		const left = (await page.locator('#variable-panel').boundingBox())!;
		const divider = (await page.locator('#panel-divider').boundingBox())!;
		const right = (await page.locator('.template-panel').boundingBox())!;
		expect(right.width).toBeGreaterThan(left.width);
		expect(left.x + left.width).toBeCloseTo(divider.x);
		expect(divider.x + divider.width).toBeCloseTo(right.x);
		await page.setViewportSize({ width: 900, height: 768 });
		await expect.poll(() => page.evaluate(() => {
			const top = document.querySelector('.template-panel')!.getBoundingClientRect();
			const bottom = document.querySelector('#variable-panel')!.getBoundingClientRect();
			return bottom.top - top.bottom;
		})).toBeGreaterThan(0);
		await page.locator('#sidebar-resize-handle').press('ArrowRight');
		const width = (await page.locator('#nav-sidebar').boundingBox())!.width;
		await page.reload();
		expect((await page.locator('#nav-sidebar').boundingBox())!.width).toBe(width);
	});

	test('hiding the template fills the workspace with all variables and restores the saved split', async ({ page }) => {
		await page.setViewportSize({ width: 1440, height: 900 });
		await loadPageWithData(page, {
			tabs: [defaultTab({ template: '{{SHARED:style}} {{TEXT}}', vars: { TEXT: 'Hello world' } })],
		});
		const variables = page.locator('#variable-panel');
		const template = page.locator('#template-panel');
		const divider = page.locator('#panel-divider');
		const field = page.locator('[data-var="TEXT"]');
		await divider.press('ArrowRight');
		const left = (await variables.boundingBox())!;
		const right = (await template.boundingBox())!;
		const originalHeight = (await field.boundingBox())!.height;
		await field.focus();
		await field.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(6, 11));
		await page.getByRole('button', { name: 'Hide template' }).click();
		const show = page.getByRole('button', { name: 'Show template' });
		await expect(show).toHaveAttribute('aria-expanded', 'false');
		await expect(template).toBeHidden();
		await expect(divider).toBeHidden();
		await expect(page.locator('#nav-sidebar')).toBeVisible();
		await expect(page.locator('.dynamic-input:visible')).toHaveCount(2);
		const full = (await variables.boundingBox())!;
		expect(full.x).toBe(left.x);
		expect(full.x + full.width).toBeCloseTo(right.x + right.width);
		expect((await field.boundingBox())!.height).toBeGreaterThan(originalHeight);

		await page.locator('#focus-mode').click();
		await expect(field).toBeFocused();
		await expect(page.locator('.shared-var-block')).toBeHidden();
		await page.keyboard.type('there');
		await page.keyboard.press('Escape');
		await expect(page.locator('.shared-var-block')).toBeVisible();
		await expect(template).toBeHidden();
		await page.reload();
		await expect(template).toBeHidden();
		await expect(field).toHaveValue('Hello there');
		await show.press('Enter');
		await expect(page.getByRole('button', { name: 'Hide template' })).toHaveAttribute('aria-expanded', 'true');
		await expect(divider).toBeVisible();
		expect((await variables.boundingBox())!.width).toBeCloseTo(left.width);
		await page.reload();
		await expect(template).toBeVisible();
	});

	test('the template stays available for new flows without losing the layout preference', async ({ page }) => {
		await loadPageWithData(page, { tabs: [defaultTab({ template: '{{TEXT}}' })] });
		await page.locator('#toggle-template').click();
		await page.locator('#focus-mode').click();
		await expect(page.locator('[data-var="TEXT"]')).toBeFocused();
		await page.keyboard.press('Escape');
		await page.locator('#add-tab-action').click();
		await expect(page.locator('#template')).toBeVisible();
		await expect(page.locator('#toggle-template')).toBeDisabled();
		await page.locator('#template').fill('Draft {{NEW}}');
		await expect(page.locator('#toggle-template')).toBeEnabled();
		await expect(page.locator('#template')).toBeFocused();
		await page.locator('#new-version').click();
		await page.locator('#name-input').press('Enter');
		await expect(page.locator('#template')).toBeVisible();
		await page.locator('.tab-label').first().click();
		await expect(page.locator('#template')).toBeHidden();
		await expect(page.locator('[data-var="TEXT"]')).toBeVisible();
	});

	test('mobile users can scroll through variables and open a hidden template from Review', async ({ page }) => {
		await page.setViewportSize({ width: 320, height: 640 });
		await loadPageWithData(page, {
			tabs: [defaultTab({ template: '{{A}} {{B}} {{C}} {{D}} {{E}} {{TAB:Missing}}' })], lang: 'es',
		});
		await page.getByRole('button', { name: 'Ocultar plantilla' }).click();
		await expect(page.locator('#template')).toBeHidden();
		await page.locator('[data-var="E"]').fill('Last value');
		await expect(page.locator('[data-var="E"]')).toBeInViewport();
		await expect(page.getByRole('button', { name: 'Mostrar plantilla' })).toBeInViewport({ ratio: 1 });
		await page.locator('#review-issues').click();
		await page.locator('.preview-warning.error-tag').click();
		const editor = page.locator('#template');
		await expect(editor).toBeFocused();
		await expect(editor).toBeInViewport();
		expect(await editor.evaluate((el: HTMLTextAreaElement) => el.value.slice(el.selectionStart, el.selectionEnd))).toBe('{{TAB:Missing}}');
	});

	for (const [width, lang, theme] of [[320, 'es', 'light'], [390, 'en', 'dark'], [768, 'es', 'dark']] as const) {
		test('mobile controls and wrapped text at ' + width + 'px', async ({ page }) => {
			await page.setViewportSize({ width, height: 800 });
			await loadPageWithData(page, {
				tabs: [defaultTab({ name: 'A long name '.repeat(9), template: 'a'.repeat(180) + '\n{{VALUE}}' })],
				lang, theme,
			});
			await expect(page.locator('#nav-sidebar')).toBeHidden();
			const input = page.locator('#template');
			await expect.poll(() => input.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
			await expect.poll(() => page.locator('#template-lines > div').first().evaluate(el => el.offsetHeight)).toBeGreaterThan(26);
			for (const selector of ['#new-version', '#lang-generate', '#lang-preview', '#cog-action', '#version-select']) {
				const bounds = (await page.locator(selector).boundingBox())!;
				expect(bounds.height).toBeGreaterThanOrEqual(44);
				expect(bounds.x).toBeGreaterThanOrEqual(0);
				expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
				expect(bounds.y + bounds.height).toBeLessThanOrEqual(800);
			}
			await page.locator('#mobile-hamburger-btn').click();
			await expect(page.locator('#drawer-close')).toBeFocused();
			await page.locator('#flow-search').fill('absent');
			await expect(page.locator('.no-results')).toBeVisible();
			await page.locator('#flow-search-clear').click();
			await expect(page.locator('.tab')).toHaveCount(1);
			await page.keyboard.press('Escape');
			await expect(page.locator('#mobile-hamburger-btn')).toBeFocused();
			await page.locator('#new-version').click();
			await page.locator('#name-input').press('Enter');
			await expect(page.locator('#version-select option')).toHaveCount(2);
			await page.locator('#cog-action').click();
			await expect(page.locator('#lang-md')).toBeInViewport({ ratio: 1 });
		});
	}

	test('keyboard users can leave the editor, focus a variable and reorder flows', async ({ page }) => {
		await loadPageWithData(page, {
			tabs: [
				defaultTab({ template: '{{X}}', name: 'First' }),
				defaultTab({ id: 't2', template: 'other', name: 'Second' }),
			],
		});
		await page.locator('#template').focus();
		await page.keyboard.press('Escape');
		await page.keyboard.press('Tab');
		await expect(page.locator('.tag-chip')).toBeFocused();
		await page.keyboard.press('Enter');
		await expect(page.locator('.dynamic-input')).toBeFocused();
		await page.getByRole('button', { name: 'First', exact: true }).press('Alt+ArrowDown');
		expect((await workspace(page)).tabs[1].name).toBe('First');
		await page.keyboard.press('ArrowUp');
		await page.keyboard.press('Enter');
		await expect(page.locator('#template')).toHaveValue('other');
	});

	test('input undo stays with its original flow after switching', async ({ page }) => {
		await loadPageWithData(page, {
			tabs: [
				defaultTab({ template: '{{X}}', vars: { X: 'First' }, system: 'private' }),
				defaultTab({ id: 't2', template: '{{X}}', vars: { X: 'Second' } }),
			],
		});
		await page.locator('#clear-inputs').click();
		await page.locator('#modal-confirm-btn').click();
		await page.locator('.tab-label').last().click();
		await page.locator('.toast-undo').click();
		await expect(page.locator('.dynamic-input')).toHaveValue('Second');
		await page.locator('.tab-label').first().click();
		await page.locator('#version-select').selectOption({ index: 1 });
		await expect(page.locator('.dynamic-input')).toHaveValue('First');
	});
});
