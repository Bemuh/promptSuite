import { expect, test } from '@playwright/test';
import { defaultTab, loadPage, loadPageWithData, workspace } from './helpers';

test('the color layer uses the same tag rules, size and scroll position as the editor', async ({ page }) => {
	await loadPage(page);
	const source = 'Example \\{{LITERAL}} {{NAME}} {{SHARED:style}} {{TAB:Intro}} <b>plain text</b>\n';
	const template = page.locator('#template');
	const layer = page.locator('#syntax');
	await template.fill(source);
	expect(await layer.textContent()).toBe(source);
	await expect(layer.locator('.local')).toHaveText('{{NAME}}');
	await expect(layer.locator('.shared')).toHaveText('{{SHARED:style}}');
	await expect(layer.locator('.linked')).toHaveText('{{TAB:Intro}}');
	await expect(layer.locator('b')).toHaveCount(0);
	await template.fill(source.repeat(60));
	for (const width of [1280, 390]) {
		await page.setViewportSize({ width, height: 750 });
		await template.evaluate(el => { el.scrollTop = el.scrollHeight; });
		await expect.poll(() => page.evaluate(() => {
			const input = document.getElementById('template')!;
			const syntax = document.getElementById('syntax')!;
			return [input.scrollTop - syntax.scrollTop, input.clientWidth - syntax.clientWidth,
				input.scrollHeight - syntax.scrollHeight];
		})).toEqual([0, 0, 0]);
	}
});

test('autocomplete uses local, shared and flow suggestions and supports keyboard, click and escapes', async ({ page }) => {
	await loadPageWithData(page, {
		tabs: [
			defaultTab({ name: 'Main', template: '{{NAME}} ', vars: { NAME: 'Jane' } }),
			defaultTab({ id: 'b', name: 'Intro', template: '{{OTHER}} {{SHARED:style}}', vars: { OTHER: 'private' } }),
		],
	});
	const template = page.locator('#template');
	const popup = page.locator('#suggestions');
	await template.press('Control+End');
	await page.keyboard.type('{{');
	await expect(popup.getByRole('option')).toHaveCount(3);
	await expect(popup).not.toContainText('OTHER');
	await page.keyboard.press('ArrowDown');
	await expect(popup.locator('[aria-selected=true]')).toContainText('SHARED:style');
	await page.keyboard.press('Enter');
	await expect(template).toHaveValue('{{NAME}} {{SHARED:style}}');
	await expect(popup).toBeHidden();
	await page.keyboard.type(' {{intr');
	await popup.getByRole('option').click();
	await expect(template).toHaveValue('{{NAME}} {{SHARED:style}} {{TAB:Intro}}');
	await expect(template).toBeFocused();
	await page.keyboard.type(' \\{{');
	await expect(popup).toBeHidden();
	await page.keyboard.type(' {{n');
	await page.keyboard.press('Escape');
	await expect(popup).toBeHidden();
	await expect(template).toBeFocused();
	await page.keyboard.press('Control+Space');
	await page.keyboard.press('Tab');
	await expect(template).toHaveValue('{{NAME}} {{SHARED:style}} {{TAB:Intro}} \\{{ {{NAME}}');
	await page.reload();
	await expect(template).toHaveValue('{{NAME}} {{SHARED:style}} {{TAB:Intro}} \\{{ {{NAME}}');
});

test('autocomplete can replace a partial tag without swallowing the following text', async ({ page }) => {
	await loadPageWithData(page, { tabs: [defaultTab({ template: 'Hello {{NA}} next', vars: { NAME: 'Lee' } })] });
	const editor = page.locator('#template');
	await editor.focus();
	await editor.evaluate((field: HTMLTextAreaElement) => field.setSelectionRange(10, 10));
	await editor.press('Control+Space');
	await page.locator('#suggestions [role=option]').filter({ hasText: '{{NAME}}' }).click();
	await expect(editor).toHaveValue('Hello {{NAME}} next');
});

test('compare two versions without switching the active one or losing the last edit', async ({ page }) => {
	await loadPageWithData(page, {
		tabs: [{
			name: 'Example', activeVersionId: 'c', versions: [
				{ id: 'a', name: 'A', template: 'old\nfixed\nold end' },
				{ id: 'b', name: 'B', template: 'hello\nkeep\nold' },
				{ id: 'c', name: 'C', template: 'draft' }
			],
		}],
	});
	const editor = page.locator('#template');
	await editor.fill('hello\nkeep\n<ins>new</ins>\nend');
	await page.locator('#compare-versions').click();
	const panel = page.locator('#comparison-panel');
	await expect(panel.locator('select')).toHaveCount(2);
	await expect(panel.locator('.diff-line.removed div')).toHaveText('old');
	await expect(panel.locator('.diff-line.added div')).toHaveText(['<ins>new</ins>', 'end']);
	await expect(panel.locator('ins')).toHaveCount(0);
	await panel.locator('select').first().selectOption('a');
	await panel.locator('select').last().selectOption('a');
	await expect(panel).toContainText('identical');
	await page.keyboard.press('Escape');
	await expect(page.locator('#version-select')).toHaveValue('c');
	await expect(editor).toHaveValue('hello\nkeep\n<ins>new</ins>\nend');
	await page.reload();
	expect((await workspace(page)).tabs[0].activeVersionId).toBe('c');
});

test('resize panels by mouse or keyboard, persist and reset the split', async ({ page }) => {
	await page.setViewportSize({ width: 1500, height: 800 });
	await loadPage(page);
	const handle = page.locator('#panel-divider');
	const box = (await handle.boundingBox())!;
	const panel = page.locator('.template-panel');
	const initial = (await panel.boundingBox())!.width;
	await page.mouse.move(box.x + 10, box.y + 140);
	await page.mouse.down();
	await page.mouse.move(box.x + 140, box.y + 140, { steps: 4 });
	await page.mouse.up();
	const moved = (await panel.boundingBox())!.width;
	expect(moved).toBeLessThan(initial - 100);
	await handle.press('ArrowRight');
	const keyboard = (await panel.boundingBox())!.width;
	expect(keyboard).toBeLessThan(moved);
	const savedTemplateWidth = await page.evaluate(() => Number(localStorage.getItem('editor_split_v1')));
	expect(savedTemplateWidth).toBe(100 - Number(await handle.getAttribute('aria-valuenow')));
	await page.reload();
	expect((await panel.boundingBox())!.width).toBeCloseTo(keyboard);
	await handle.press('ArrowLeft');
	expect((await panel.boundingBox())!.width).toBeCloseTo(moved);
	await handle.dblclick();
	expect((await panel.boundingBox())!.width).toBeCloseTo(initial);
	await page.setViewportSize({ width: 768, height: 720 });
	await expect(handle).toBeHidden();
});

test('focus mode keeps selection and edits, restores the panels and enables issue navigation', async ({ page }) => {
	await loadPage(page);
	const editor = page.locator('#template');
	await editor.fill('Focus {{FIRST}}');
	await editor.press('Control+Shift+f');
	await expect(page.locator('#focus-mode')).toHaveAttribute('aria-pressed', 'true');
	await expect(page.locator('#variable-panel')).toBeHidden();
	await expect(page.locator('#nav-sidebar')).toBeHidden();
	await editor.press('Control+End');
	await page.keyboard.type('!');
	await page.keyboard.press('Escape');
	await expect(page.locator('#variable-panel')).toBeVisible();
	await expect(page.locator('#nav-sidebar')).toBeVisible();
	await expect(editor).toHaveValue('Focus {{FIRST}}!');
	await page.locator('#focus-mode').click();
	await page.locator('#review-issues').click();
	await page.locator('.preview-warning').click();
	await expect(page.locator('[data-var="FIRST"]')).toBeFocused();
	await expect(page.locator('#focus-mode')).toHaveAttribute('aria-pressed', 'false');
});

test('the focus button expands only the selected variable and preserves its text selection', async ({ page }) => {
	await loadPageWithData(page, {
		tabs: [defaultTab({ template: '{{FIRST}} {{TEXT}}', vars: { TEXT: 'Hello world' } })],
	});
	const field = page.locator('[data-var="TEXT"]');
	const toggle = page.locator('#focus-mode');
	await field.focus();
	await field.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(6, 11));
	await toggle.click();
	await expect(field).toBeFocused();
	await expect(page.locator('.template-panel')).toBeHidden();
	await expect(page.locator('[data-var="FIRST"]')).toBeHidden();
	await expect(page.locator('#nav-sidebar')).toBeHidden();
	await expect(page.locator('#panel-divider')).toBeHidden();
	await expect(page.locator('.var-name:visible')).toHaveText('TEXT');
	const expanded = (await field.boundingBox())!;
	expect(expanded.width).toBeGreaterThan(1000);
	expect(expanded.height).toBeGreaterThan(400);
	await page.keyboard.type('there');
	await page.keyboard.press('Escape');
	await expect(field).toBeFocused();
	await expect(field).toHaveValue('Hello there');
	await expect(page.locator('[data-var="FIRST"]')).toBeVisible();
	await expect(page.locator('#panel-divider')).toBeVisible();
	await page.locator('#template').click();
	await toggle.click();
	await expect(page.locator('#template')).toBeFocused();
	await expect(page.locator('#variable-panel')).toBeHidden();
});

test('a long variable keeps the selected text in view when leaving focus mode', async ({ page }) => {
	await loadPage(page);
	const field = page.locator('.dynamic-input').last();
	const value = 'Words that wrap when the variable panel gets narrower. '.repeat(100);
	await field.fill(value);
	await field.press('Control+End');
	await field.press('Shift+ArrowLeft');
	await page.keyboard.press('Control+Shift+f');
	await page.keyboard.press('Escape');
	await expect(field).toBeFocused();
	await expect.poll(() => field.evaluate(el => el.scrollHeight - el.scrollTop - el.clientHeight)).toBeLessThan(25);
	await page.keyboard.type('!');
	await expect(field).toHaveValue(value.slice(0, -1) + '!');
});

test('focus mode follows a shared variable chip on mobile and can jump to a broken link', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 800 });
	await loadPageWithData(page, {
		tabs: [defaultTab({ template: '{{TEXT}} {{SHARED:style}} {{TAB:Missing}}' })],
	});
	const field = page.locator('[data-var="SHARED:style"]');
	await page.locator('.tag-chip.shared').click();
	await page.keyboard.press('Control+Shift+f');
	await expect(field).toBeFocused();
	await expect(field).toBeInViewport({ ratio: 1 });
	await expect(page.locator('.shared-var-badge')).toBeVisible();
	await expect(page.locator('.editor:visible')).toHaveCount(1);
	await page.keyboard.type('Concise');
	await page.setViewportSize({ width: 390, height: 540 });
	await expect(field).toBeInViewport({ ratio: 1 });
	await expect(page.locator('.shared-var-block .mod-label')).toBeInViewport({ ratio: 1 });
	await page.locator('#focus-mode').click();
	await expect(field).toBeFocused();
	await expect(field).toBeInViewport({ ratio: 1 });
	await expect(field).toHaveValue('Concise');
	await page.locator('#focus-mode').click();
	await page.locator('#review-issues').click();
	await page.locator('.preview-warning.error-tag').click();
	await expect(page.locator('#template')).toBeFocused();
	await expect(page.locator('#focus-mode')).toHaveAttribute('aria-pressed', 'false');
});

test('a pending variable refresh keeps focus by name and a new flow defaults to the template', async ({ page }) => {
	await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
	await loadPageWithData(page, { tabs: [defaultTab({ template: '{{A}} {{B}}', vars: { B: 'Hello world' } })] });
	await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
	await page.locator('#template').fill('{{B}} {{C}}');
	const field = page.locator('[data-var="B"]');
	await field.focus();
	await field.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(6, 11));
	await page.keyboard.press('Control+Shift+f');
	await page.clock.fastForward(300);
	await expect(page.locator('[data-var="C"]')).toHaveCount(1);
	await expect(field).toBeFocused();
	await page.keyboard.type('again');
	await expect(field).toHaveValue('Hello again');
	await page.keyboard.press('Control+Shift+n');
	await expect(page.locator('#template')).toBeFocused();
	await expect(page.locator('#variable-panel')).toBeHidden();
});

test('logo and favicon are the same letter-free paths in every theme', async ({ page }) => {
	await loadPage(page);
	for (const id of ['miku-light', 'light', 'oled-black', 'miku-black']) {
		await page.locator('#theme-picker').click();
		await page.locator('#theme-menu button[value="' + id + '"]').click();
		const result = await page.evaluate(() => {
			const svg = document.getElementById('studio-logo')!;
			const href = document.getElementById('favicon')!.getAttribute('href')!;
			const raw = decodeURIComponent(href.slice(href.indexOf(',') + 1));
			const icon = new DOMParser().parseFromString(raw, 'image/svg+xml');
			const data = (root: Document | Element) => Array.from(root.querySelectorAll('path'), p => p.getAttribute('d'));
			return [data(icon).length > 1, JSON.stringify(data(icon)) === JSON.stringify(data(svg)),
				!icon.querySelector('text, image, parsererror'), !/currentColor|var\(/.test(raw),
				raw.includes(getComputedStyle(document.body).getPropertyValue('--shared').trim())];
		});
		expect(result).toEqual([true, true, true, true, true]);
	}
});
