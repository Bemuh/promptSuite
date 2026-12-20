import { test, expect } from '@playwright/test';
import { loadPage, loadPageWithData } from './helpers';

test.describe('Theme & Language', () => {
	test('the top bar selects and saves all four palettes without changing edits', async ({ page }) => {
		await loadPage(page);
		const picker = page.locator('#theme-picker');
		const menu = page.locator('#theme-menu');
		const favicon = page.locator('link[rel="icon"]');
		const paletteIcons = new Set<string>();
		await expect(picker).toHaveText('Miku Black');
		await page.locator('#template').fill('Keep {{EXAMPLE}}');
		await page.locator('[data-var="EXAMPLE"]').fill('my input');
		for (const [id, name, base, primary] of [
			['miku-light', 'Miku Light', 'rgb(251, 246, 250)', 'rgb(72, 212, 196)'],
			['oled-black', 'OLED Black', 'rgb(0, 0, 0)', 'rgb(40, 98, 217)'],
			['light', 'Light', 'rgb(244, 246, 250)', 'rgb(40, 98, 217)'],
			['miku-black', 'Miku Black', 'rgb(0, 0, 0)', 'rgb(72, 212, 196)'],
		]) {
			await picker.click();
			await expect(menu.getByRole('button')).toHaveCount(4);
			await menu.getByRole('button', { name, exact: true }).click();
			await expect(menu).toBeHidden();
			await expect(picker).toBeFocused();
			await expect(page.locator('body')).toHaveCSS('background-color', base);
			await expect(page.locator('#lang-generate')).toHaveCSS('background-color', primary);
			await expect(page.locator('#template')).toHaveValue('Keep {{EXAMPLE}}');
			await expect(page.locator('[data-var="EXAMPLE"]')).toHaveValue('my input');
			const url = await favicon.getAttribute('href');
			expect(url).toMatch(/^data:image\/svg\+xml,/);
			paletteIcons.add(url!);
			await page.reload();
			await expect(favicon).toHaveAttribute('href', url!);
			await expect(page.locator('body')).toHaveAttribute('data-theme', id);
			await expect(picker).toHaveText(name);
			await expect(menu.locator('[aria-pressed="true"]')).toHaveText(name);
		}
		expect(paletteIcons.size).toBe(4);
	});

	test('settings changes brightness within the selected palette', async ({ page }) => {
		await loadPageWithData(page, { theme: 'dark' });
		const toggle = async (target: string) => {
			await page.locator('#nav-header-action').click();
			await page.getByRole('button', { name: 'Switch to ' + target, exact: true }).click();
			await expect(page.locator('#theme-picker')).toHaveText(target);
		};
		const picker = page.locator('#theme-picker');
		await expect(picker).toHaveText('Miku Black');
		await toggle('Miku Light');
		await toggle('Miku Black');
		await picker.click();
		await page.locator('#theme-menu button[value="light"]').click();
		await toggle('OLED Black');
		await toggle('Light');
	});

	test('theme picker works with a keyboard and fits a narrow mobile screen', async ({ page }) => {
		await page.setViewportSize({ width: 320, height: 640 });
		await loadPageWithData(page, { lang: 'es', theme: 'light' });
		const picker = page.locator('#theme-picker');
		await expect(picker).toHaveAccessibleName('Tema · Claro');
		await picker.press('Enter');
		await expect(page.locator('#theme-menu')).toBeInViewport({ ratio: 1 });
		await expect(page.locator('#theme-menu [aria-pressed="true"]')).toBeFocused();
		await page.keyboard.press('ArrowUp');
		await page.keyboard.press('Enter');
		await expect(picker).toHaveAccessibleName('Tema · Negro OLED');
		await picker.click();
		await page.keyboard.press('Escape');
		await expect(picker).toBeFocused();
		await expect(picker).toHaveAttribute('aria-expanded', 'false');
	});

	test('toggle language switches all UI strings to Spanish', async ({ page }) => {
		await loadPage(page);
		await page.locator('#nav-header-action').click();
		await page.locator('#btn-lang-toggle').click();

		await expect(page.locator('#lang-generate')).toHaveText('Generar y Copiar Prompt');
		await expect(page.locator('#add-tab-action')).toHaveText('+ Nuevo Flujo');
		await expect(page.locator('#btn-lang-toggle')).toHaveText('Idioma: ES');
	});

	test('toggle language back to English', async ({ page }) => {
		await loadPageWithData(page, { lang: 'es' });
		await page.locator('#nav-header-action').click();
		await page.locator('#btn-lang-toggle').click();

		await expect(page.locator('#lang-generate')).toHaveText('Generate & Copy Prompt');
		await expect(page.locator('#add-tab-action')).toHaveText('+ New Flow');
	});

	test('all main EN i18n keys have visible UI representation', async ({ page }) => {
		await loadPage(page);
		// Check key UI elements are not empty
		await expect(page.locator('#lang-generate')).not.toBeEmpty();
		await expect(page.locator('#add-tab-action')).not.toBeEmpty();
		await expect(page.locator('#new-version')).toHaveText('New version');
		await expect(page.locator('#template-heading')).toHaveText('Template');
		await expect(page.locator('#version-select')).toHaveAccessibleName('Active version');
		await expect(page.locator('#lang-preview')).not.toBeEmpty();
	});

	test('all main ES i18n keys have visible UI representation', async ({ page }) => {
		await loadPageWithData(page, { lang: 'es' });
		await expect(page.locator('#lang-generate')).not.toBeEmpty();
		await expect(page.locator('#add-tab-action')).not.toBeEmpty();
		await expect(page.locator('#new-version')).toHaveText('Nueva versión');
		await expect(page.locator('#template-heading')).toHaveText('Plantilla');
		await expect(page.locator('#version-select')).toHaveAccessibleName('Versión activa');
		await expect(page.locator('#lang-preview')).not.toBeEmpty();
	});
});
