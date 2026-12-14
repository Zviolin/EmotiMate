import { test, expect, Page } from '@playwright/test';
import { waitForApp } from './helpers';

/** 侧栏是否可见（left >= 0 视为展开）。 */
async function sidebarVisible(page: Page): Promise<boolean> {
  const panel = page.locator('.sidebar-panel');
  if ((await panel.count()) === 0) return false;
  const box = await panel.boundingBox();
  return !!box && box.x >= 0;
}

test.describe('侧栏开关（回归测试）', () => {
  test('顶部按钮能展开侧栏', async ({ page }) => {
    await waitForApp(page);
    expect(await sidebarVisible(page)).toBe(false);

    await page.locator('.cf-btn').first().click();
    await page.waitForTimeout(600);
    expect(await sidebarVisible(page)).toBe(true);
  });

  test('侧栏内的关闭按钮能关闭侧栏', async ({ page }) => {
    await waitForApp(page);
    await page.locator('.cf-btn').first().click();
    await page.waitForTimeout(600);
    expect(await sidebarVisible(page)).toBe(true);

    // 侧栏右上角的 X
    await page.locator('.sidebar-header-close-btn').click();
    await page.waitForTimeout(700);
    expect(await sidebarVisible(page)).toBe(false);
  });

  test('顶部按钮能再次关闭侧栏', async ({ page }) => {
    await waitForApp(page);
    const topBtn = page.locator('.cf-btn').first();

    await topBtn.click();
    await page.waitForTimeout(600);
    expect(await sidebarVisible(page)).toBe(true);

    await topBtn.click();
    await page.waitForTimeout(700);
    expect(await sidebarVisible(page)).toBe(false);
  });

  test('反复开关五次状态正确', async ({ page }) => {
    await waitForApp(page);
    const topBtn = page.locator('.cf-btn').first();

    for (let i = 0; i < 5; i++) {
      await topBtn.click();
      await page.waitForTimeout(500);
      expect(await sidebarVisible(page), `第 ${i * 2 + 1} 次点击后应展开`).toBe(true);

      await topBtn.click();
      await page.waitForTimeout(500);
      expect(await sidebarVisible(page), `第 ${i * 2 + 2} 次点击后应收起`).toBe(false);
    }
  });

  test('关闭按钮与顶部按钮状态同步', async ({ page }) => {
    await waitForApp(page);
    await page.locator('.cf-btn').first().click();
    await page.waitForTimeout(600);

    // 用 X 关闭
    await page.locator('.sidebar-header-close-btn').click();
    await page.waitForTimeout(700);

    // 顶部按钮的 title 应回到「展开侧边栏」
    const title = await page.locator('.cf-btn').first().getAttribute('title');
    expect(title).toContain('展开');
  });
});
