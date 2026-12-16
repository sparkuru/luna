import assert from 'node:assert/strict';
import { chromium, expect } from '@playwright/test';
import { preview } from 'vite';
import './build.mjs';

const server = await preview({
  configFile: false,
  build: { outDir: '.devhome/mantine-fixture' },
  preview: { host: '127.0.0.1', port: 0 },
});
const browser = await chromium.launch({ channel: 'chrome' });
try {
  for (const width of [375, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 800 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => {
      window.violations = [];
      document.addEventListener('securitypolicyviolation', e =>
        window.violations.push([e.effectiveDirective, e.blockedURI]));
    });
    await page.goto(server.resolvedUrls.local[0]);
    // The fixture is static and has no service worker. Verify local resources
    // after load. The production offline suite separately verifies reload.
    await page.context().setOffline(true);
    const button = name => page.getByRole('button', { name, exact: true });
    await expect(button('详情')).toBeVisible();
    await expect(button('详情')).toHaveCSS('background-color', 'rgb(79, 70, 229)');
    for (const control of [button('详情'), button('记账'), page.getByLabel('备注'),
      page.getByLabel('分类').and(page.locator('input')), button('月份')]) {
      const bounds = await control.boundingBox();
      assert.ok(bounds && bounds.height >= 44 && bounds.width >= 44,
        control + ' must be at least 44×44, got ' + JSON.stringify(bounds));
    }
    await button('月份').click();
    await button('Dec').click();
    await expect(button('月份')).toContainText('December');
    await page.getByLabel('备注').fill('午餐');
    await expect(page.getByLabel('备注')).toHaveValue('午餐');
    await page.getByLabel('分类').and(page.locator('input')).click();
    await page.getByRole('option', { name: '餐饮' }).click();
    await expect(page.getByLabel('分类').and(page.locator('input'))).toHaveValue('餐饮');
    await page.getByText('支出', { exact: true }).click();
    await expect(page.getByRole('radio', { name: '支出' })).toBeChecked();
    await button('更多').click();
    await page.getByRole('menuitem', { name: '编辑' }).click();
    for (const name of ['详情', '记账']) {
      const trigger = button(name);
      await trigger.click();
      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible();
      await expect.poll(() => dialog.evaluate(el => el.contains(document.activeElement))).toBe(true);
      await expect(page.locator('body')).toHaveCSS('overflow', 'hidden');
      const top = await page.evaluate(() => scrollY);
      await page.mouse.move(5, 700);
      await page.mouse.wheel(0, 400);
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      assert.equal(await page.evaluate(() => scrollY), top);
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      await expect(trigger).toBeFocused();
      await expect(page.locator('body')).not.toHaveCSS('overflow', 'hidden');
      await page.mouse.wheel(0, 400);
      await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(top);
      await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    }
    assert.deepEqual(await page.evaluate(() => window.violations), []);
    assert.deepEqual(errors, []);
    await page.close();
    console.log('Controls passed at', width);
  }
} finally {
  await browser.close();
  await server.close();
}
