import { test, expect, Page } from '@playwright/test';

/** 等待启动屏消失（SplashScreen 约 3.2 秒）。 */
export async function waitForApp(page: Page) {
  await page.goto('/');
  await page.waitForSelector('.cf-layout', { timeout: 20_000 });
  // 等 splash 完全退出
  await page.waitForTimeout(500);
}

/** 打开设置面板。 */
export async function openSettings(page: Page) {
  // 先展开侧栏
  const sidebarBtn = page.locator('.cf-btn').first();
  await sidebarBtn.click();
  await page.waitForTimeout(400);
  await page.locator('.sidebar-nav-btn').last().click();
  await page.waitForSelector('.settings-modal', { timeout: 10_000 });
}

/** 切换到设置面板的某个 tab。 */
export async function switchSettingsTab(page: Page, label: string) {
  await page.locator('.settings-modal-nav-btn', { hasText: label }).click();
  await page.waitForTimeout(250);
}
