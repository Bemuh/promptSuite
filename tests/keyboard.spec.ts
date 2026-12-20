import { test, expect } from '@playwright/test';
import { loadPage, loadPageWithData, defaultTab } from './helpers';

test.describe('Keyboard Shortcuts & Accessibility', () => {
	test('Ctrl+Enter triggers generate', async ({ page }) => {
		await loadPageWithData(page, {
			tabs: [defaultTab({ id: 't1', name: 'Test', template: 'keyboard test' })],
		});
		await page.keyboard.press('Control+Enter');
		await expect(page.locator('.toast')).toBeVisible();
	});

	test('Ctrl+Shift+N creates new flow', async ({ page }) => {
		await loadPage(page);
		const initialCount = await page.locator('#tabs-list .tab').count();
		await page.keyboard.press('Control+Shift+N');
		const newCount = await page.locator('#tabs-list .tab').count();
		expect(newCount).toBe(initialCount + 1);
	});

	test('Escape closes open modal', async ({ page }) => {
		await loadPage(page);
		// Open tutorial
		await page.locator('#nav-header-action').click();
		await page.locator('#btn-tutorial-trigger').click();
		await expect(page.locator('#modal-overlay')).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(page.locator('#modal-overlay')).not.toBeVisible();
	});

	test('Escape closes dropdown menus', async ({ page }) => {
		await loadPage(page);
		await page.locator('#cog-action').click();
		await expect(page.locator('#cog-dropdown')).toHaveClass(/show/);
		await page.keyboard.press('Escape');
		await expect(page.locator('#cog-dropdown')).not.toHaveClass(/show/);
	});

	test('Tab key inside editor inserts tab character', async ({ page }) => {
		await loadPage(page);
		await page.locator('#template').click();
		await page.locator('#template').fill('line1');
		await page.keyboard.press('Tab');
		const value = await page.locator('#template').inputValue();
		expect(value).toContain('\t');
	});

	test('ARIA attributes are present on modal', async ({ page }) => {
		await loadPage(page);
		const modal = page.locator('#modal-overlay');
		await expect(modal).toHaveAttribute('role', 'dialog');
		await expect(modal).toHaveAttribute('aria-modal', 'true');
	});

	test('flow navigation announces the current flow and exposes separate actions', async ({ page }) => {
		await loadPage(page);
		const flows = page.getByRole('list', { name: 'Flows' });
		const active = flows.getByRole('button', { name: 'New Prompt Template' });
		await expect(active).toHaveAttribute('aria-current', 'true');
		await expect(active).toHaveAttribute('aria-controls', 'workspace');
		await expect(flows.getByRole('button', { name: 'Duplicate flow' })).toBeVisible();
	});

	test('the static template heading labels the editor and the timestamp shows details on hover or focus', async ({ page }) => {
		const stamp = '20/12/2026 09:47:24 (GMT-5)';
		await loadPageWithData(page, { tabs: [defaultTab({ ts: { tpl: stamp } })] });
		await expect(page.getByRole('heading', { name: 'Template', exact: true })).toBeVisible();
		await expect(page.locator('#template')).toHaveAccessibleName('Template');
		await expect(page.locator('.template-panel [aria-expanded]')).toHaveCount(0);
		const label = page.locator('#ts-tpl');
		await expect(label.locator('#template-time')).toHaveText(/^\d{2}:\d{2}$/);
		const full = await label.getAttribute('aria-label');
		expect(full).toMatch(/^Modified \d{2}\/\d{2}\/\d{4} \d{2}:\d{2}:\d{2} \(GMT.*\)$/);
		const details = () => label.evaluate(el => getComputedStyle(el, '::after').content);
		await label.hover();
		expect(await details()).toContain(full);
		await page.mouse.move(0, 0);
		await page.locator('#rename-version').press('Tab');
		await expect(label).toBeFocused();
		expect(await details()).toContain(full);
		await page.keyboard.press('Tab');
		await expect(page.locator('#template')).toBeFocused();
	});

	test('modal focus goes to confirm button on open', async ({ page }) => {
		await loadPage(page);
		await page.locator('#nav-header-action').click();
		await page.locator('#btn-tutorial-trigger').click();
		// Confirm button should be focused
		const focused = await page.evaluate(() => document.activeElement?.id);
		expect(focused).toBe('modal-confirm-btn');
	});
});
