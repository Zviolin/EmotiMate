import { test, expect, Page } from '@playwright/test';
import { waitForApp } from './helpers';

/** 侧栏是否可见（left >= 0 视为展开）。 */
async function sidebarVisible(page: Page): Promise<boolean> {
  const panel = page.locator('.sidebar-panel');
  if ((await panel.count()) === 0) return false;
  const box = await panel.boundingBox();
  return !!box && box.x >= 0;
}

/** 展开侧栏（顶部展开按钮只在侧栏收起时存在）。 */
async function expandSidebar(page: Page) {
  await page.locator('.cf-sidebar-toggle').click();
  await page.waitForTimeout(600);
}

/** 用侧栏内的 X 关闭侧栏。 */
async function closeSidebar(page: Page) {
  await page.locator('.sidebar-header-close-btn').click();
  await page.waitForTimeout(700);
}

test.describe('侧栏开关（回归测试）', () => {
  test('顶部按钮能展开侧栏', async ({ page }) => {
    await waitForApp(page);
    expect(await sidebarVisible(page)).toBe(false);

    await expandSidebar(page);
    expect(await sidebarVisible(page)).toBe(true);
  });

  test('侧栏内的关闭按钮能关闭侧栏', async ({ page }) => {
    await waitForApp(page);
    await expandSidebar(page);
    expect(await sidebarVisible(page)).toBe(true);

    await closeSidebar(page);
    expect(await sidebarVisible(page)).toBe(false);
  });

  test('侧栏展开后顶部展开按钮隐藏（只有一个关闭入口，不重复）', async ({ page }) => {
    await waitForApp(page);
    await expect(page.locator('.cf-sidebar-toggle')).toHaveCount(1);

    await expandSidebar(page);
    // 展开后顶部展开按钮隐藏，只有侧栏内的 X 一个关闭入口
    await expect(page.locator('.cf-sidebar-toggle')).toHaveCount(0);
    await expect(page.locator('.sidebar-header-close-btn')).toHaveCount(1);

    await closeSidebar(page);
    // 收起后展开按钮重新出现
    await expect(page.locator('.cf-sidebar-toggle')).toHaveCount(1);
  });

  test('反复开关五次状态正确', async ({ page }) => {
    await waitForApp(page);

    for (let i = 0; i < 5; i++) {
      await expandSidebar(page);
      expect(await sidebarVisible(page), `第 ${i + 1} 次展开后应可见`).toBe(true);

      await closeSidebar(page);
      expect(await sidebarVisible(page), `第 ${i + 1} 次关闭后应隐藏`).toBe(false);
    }
  });

  test('关闭后顶部按钮的 title 回到「展开侧边栏」', async ({ page }) => {
    await waitForApp(page);
    await expandSidebar(page);
    await closeSidebar(page);

    const title = await page.locator('.cf-sidebar-toggle').getAttribute('title');
    expect(title).toContain('展开');
  });
});
