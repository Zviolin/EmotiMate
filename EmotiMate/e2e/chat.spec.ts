import { test, expect } from '@playwright/test';
import { waitForApp } from './helpers';

test.describe('对话主路径', () => {
  test('页面加载并显示欢迎页', async ({ page }) => {
    await waitForApp(page);
    await expect(page.locator('.cf-welcome-title')).toBeVisible();
    await expect(page.locator('.chat-input-textarea')).toBeVisible();
  });

  test('输入框可以输入文字', async ({ page }) => {
    await waitForApp(page);
    const input = page.locator('.chat-input-textarea');
    await input.fill('你好');
    await expect(input).toHaveValue('你好');
  });

  test('发送按钮在空输入时禁用', async ({ page }) => {
    await waitForApp(page);
    const sendBtn = page.locator('.chat-input-send-btn');
    await expect(sendBtn).toBeDisabled();
    await page.locator('.chat-input-textarea').fill('测试');
    await expect(sendBtn).toBeEnabled();
  });

  test('发送消息后收到 AI 回复', async ({ page }) => {
    await waitForApp(page);
    await page.locator('.chat-input-textarea').fill('回复两个字：收到');
    await page.locator('.chat-input-send-btn').click();

    // 等待助手消息出现（流式：千帆 LLM + 逐句 TTS + FDM 表情，CPU 推理较慢，最多 90 秒）
    const assistantBubble = page.locator('.cf-bubble').last();
    await expect(assistantBubble).toBeVisible({ timeout: 10_000 });
    // 必须是真实回复，不能是前端的兜底文案（曾因后端只发 text_chunk 而假通过）
    await expect(assistantBubble).toContainText('收到', { timeout: 90_000 });
    await expect(assistantBubble).not.toContainText('抱歉，没有收到回复');
  });

  test('回车键发送消息', async ({ page }) => {
    await waitForApp(page);
    const input = page.locator('.chat-input-textarea');
    await input.fill('回车测试');
    await input.press('Enter');
    await expect(page.locator('.cf-bubble').first()).toBeVisible({ timeout: 10_000 });
  });
});
