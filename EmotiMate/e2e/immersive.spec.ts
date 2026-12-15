import { test, expect } from '@playwright/test';
import { waitForApp } from './helpers';

/** 进入沉浸模式（VRM 界面）。 */
async function enterImmersive(page: import('@playwright/test').Page) {
  await waitForApp(page);
  await page.locator('.cf-top-right-btns .cf-btn').click();
  await page.locator('.ec-layout').waitFor({ state: 'visible', timeout: 30_000 });
}

test.describe('沉浸模式侧栏（回归）', () => {
  test('打开侧栏后可以关闭', async ({ page }) => {
    await enterImmersive(page);

    await page.locator('.ec-btn').first().click();
    await expect(page.locator('.sidebar-panel')).toHaveCSS('left', '0px', { timeout: 5000 });

    await page.locator('.sidebar-header-close-btn').click();
    await expect
      .poll(async () => page.locator('.sidebar-panel').evaluate((el) => el.getBoundingClientRect().right))
      .toBeLessThan(1);
  });

  test('切到模型 tab 选择模型后仍能关闭侧栏', async ({ page }) => {
    await enterImmersive(page);

    await page.locator('.ec-btn').first().click();
    await expect(page.locator('.sidebar-panel')).toHaveCSS('left', '0px', { timeout: 5000 });

    // 切到「模型」tab
    await page.locator('.sidebar-nav-btn').nth(1).click();
    await expect(page.locator('.sidebar-header-title')).toHaveText('模型');

    // 若有模型可选，点第一个
    const model = page.locator('.sidebar-model-card, .sidebar-model-list-item').first();
    if (await model.isVisible().catch(() => false)) {
      await model.click();
      await page.waitForTimeout(500);
    }

    await page.locator('.sidebar-header-close-btn').click();
    await expect
      .poll(async () => page.locator('.sidebar-panel').evaluate((el) => el.getBoundingClientRect().right))
      .toBeLessThan(1);
  });

  test('右侧聊天记录面板默认收起且可开关', async ({ page }) => {
    await enterImmersive(page);

    const panel = page.locator('.ec-chat-panel');
    await expect(panel).toBeAttached();
    // 默认应收起（完全在视口外）
    await expect
      .poll(async () => panel.evaluate((el) => el.getBoundingClientRect().left))
      .toBeGreaterThanOrEqual(1280);

    // 打开
    await page.locator('.ec-btn').last().click();
    await expect
      .poll(async () => panel.evaluate((el) => el.getBoundingClientRect().right))
      .toBeLessThanOrEqual(1281);

    // 关闭
    await page.locator('.ec-chat-close').click();
    await expect
      .poll(async () => panel.evaluate((el) => el.getBoundingClientRect().left))
      .toBeGreaterThanOrEqual(1280);
  });
});
