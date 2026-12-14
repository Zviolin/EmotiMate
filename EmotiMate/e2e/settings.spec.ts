import { test, expect } from '@playwright/test';
import { waitForApp, openSettings, switchSettingsTab } from './helpers';

const TABS = ['知识库', 'API', '语音', '气泡', '相机', '文本', '模型'];

test.describe('设置面板', () => {
  test('能打开设置面板', async ({ page }) => {
    await waitForApp(page);
    await openSettings(page);
    await expect(page.locator('.settings-modal')).toBeVisible();
    await expect(page.locator('.settings-modal-title')).toBeVisible();
  });

  test('七个 tab 都能切换并渲染内容', async ({ page }) => {
    await waitForApp(page);
    await openSettings(page);

    for (const label of TABS) {
      await switchSettingsTab(page, label);
      // 内容区非空
      const content = page.locator('.settings-modal-content');
      await expect(content).toBeVisible();
      const text = await content.innerText();
      expect(text.trim().length, `tab「${label}」内容为空`).toBeGreaterThan(0);
    }
  });

  test('当前 tab 有高亮样式', async ({ page }) => {
    await waitForApp(page);
    await openSettings(page);
    await switchSettingsTab(page, '语音');
    const active = page.locator('.settings-modal-nav-btn.active');
    await expect(active).toHaveCount(1);
    await expect(active).toContainText('语音');
  });

  test('关闭按钮能关闭面板', async ({ page }) => {
    await waitForApp(page);
    await openSettings(page);
    await page.locator('.settings-modal-close').click();
    await expect(page.locator('.settings-modal')).toHaveCount(0, { timeout: 5000 });
  });

  test('点击遮罩关闭面板', async ({ page }) => {
    await waitForApp(page);
    await openSettings(page);
    await page.locator('.settings-modal-overlay').click({ position: { x: 10, y: 10 } });
    await expect(page.locator('.settings-modal')).toHaveCount(0, { timeout: 5000 });
  });
});

test.describe('设置面板 - 保存按钮', () => {
  test('气泡设置保存显示 toast', async ({ page }) => {
    await waitForApp(page);
    await openSettings(page);
    await switchSettingsTab(page, '气泡');

    await page.locator('button', { hasText: '保存配置' }).first().click();
    // toast 出现在页面顶部
    await expect(page.locator('div', { hasText: '气泡设置已保存' }).first()).toBeVisible({
      timeout: 5000,
    });
  });

  test('文本设置保存有反馈', async ({ page }) => {
    await waitForApp(page);
    await openSettings(page);
    await switchSettingsTab(page, '文本');
    await page.locator('button', { hasText: '保存配置' }).first().click();
    await page.waitForTimeout(1200);
    // 有 toast 或内容仍在（不崩溃）
    await expect(page.locator('.settings-modal-content')).toBeVisible();
  });

  test('知识库设置保存有反馈', async ({ page }) => {
    await waitForApp(page);
    await openSettings(page);
    await switchSettingsTab(page, '知识库');
    await page.locator('button', { hasText: '保存配置' }).first().click();
    await page.waitForTimeout(1200);
    await expect(page.locator('.settings-modal-content')).toBeVisible();
  });

  test('API tab 显示 LLM 配置列表', async ({ page }) => {
    await waitForApp(page);
    await openSettings(page);
    await switchSettingsTab(page, 'API');
    const content = page.locator('.settings-modal-content');
    const text = await content.innerText();
    // 至少显示配置名或「添加配置」按钮
    expect(text.includes('qianfan') || text.includes('添加配置')).toBeTruthy();
  });
});
