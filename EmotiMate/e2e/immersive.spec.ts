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

test.describe('沉浸模式布局（回归：内容不得与侧栏重叠）', () => {
  /** 返回 [元素左缘, 元素右缘]。 */
  const box = (page: import('@playwright/test').Page, sel: string) =>
    page.locator(sel).evaluate((el) => {
      const r = el.getBoundingClientRect();
      return [r.left, r.right];
    });

  test('侧栏展开时顶部按钮让到侧栏右侧', async ({ page }) => {
    await enterImmersive(page);
    const chatModeBtn = '.ec-top-left-btns .ec-btn:last-child';
    const [btnLeftClosed] = await box(page, chatModeBtn);
    // 侧栏收起时按钮在左侧（展开按钮占首位，故约 64px）
    expect(btnLeftClosed).toBeLessThan(120);

    await page.locator('.ec-sidebar-toggle').click();
    await expect(page.locator('.sidebar-panel')).toHaveCSS('left', '0px', { timeout: 5000 });

    // 顶部按钮必须完全在 380px 侧栏右侧，不能被压住
    await expect
      .poll(async () => (await box(page, chatModeBtn))[0], { timeout: 5000 })
      .toBeGreaterThanOrEqual(380);
  });

  test('侧栏与记录面板同时展开时，输入框在两者之间', async ({ page }) => {
    await enterImmersive(page);
    await page.locator('.ec-sidebar-toggle').click();
    await expect(page.locator('.sidebar-panel')).toHaveCSS('left', '0px', { timeout: 5000 });
    await page.locator('.ec-top-right-btns .ec-btn').last().click();
    await expect(page.locator('.ec-chat-panel')).toHaveClass(/open/, { timeout: 5000 });

    await expect
      .poll(async () => {
        const [inputLeft, inputRight] = await box(page, '.chat-input-wrapper');
        const [, panelLeft] = await box(page, '.ec-chat-panel');
        const [, sidebarRight] = await box(page, '.sidebar-panel');
        return inputLeft >= sidebarRight - 1 && inputRight <= panelLeft + 1;
      }, { timeout: 5000 })
      .toBe(true);
  });

  test('聊天记录面板展开时右侧按钮不被压住', async ({ page }) => {
    await enterImmersive(page);
    await page.locator('.ec-top-right-btns .ec-btn').last().click();
    await expect(page.locator('.ec-chat-panel')).toHaveClass(/open/, { timeout: 5000 });

    await expect
      .poll(async () => {
        const [, btnRight] = await box(page, '.ec-top-right-btns .ec-btn:last-child');
        const [panelLeft] = await box(page, '.ec-chat-panel');
        return btnRight <= panelLeft + 1;
      }, { timeout: 5000 })
      .toBe(true);
  });
});
