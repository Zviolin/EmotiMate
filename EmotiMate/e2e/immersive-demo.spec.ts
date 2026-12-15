import { test, expect } from '@playwright/test';

/**
 * VRM（沉浸模式）真实问答演示：配置千帆 → 进入 VRM → 提问 → 截图。
 *
 * 运行：E2E_BASE_URL=http://127.0.0.1:8082 npx playwright test e2e/immersive-demo.spec.ts
 */
test('VRM 界面千帆问答演示', async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.goto('/');
  await page.waitForTimeout(4500);

  // ---- 1. 打开设置，确认 API 面板里的千帆配置 ----
  await page.locator('.cf-sidebar-toggle').click();
  await expect(page.locator('.sidebar-panel')).toHaveCSS('left', '0px', { timeout: 8000 });
  await page.locator('.sidebar-nav-btn').last().click(); // 设置
  await page.locator('.settings-modal').waitFor({ state: 'visible', timeout: 15_000 });
  await page.waitForTimeout(1200);

  // 切到 API tab
  await page.getByText('API', { exact: true }).click();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'shots/vrm-1-api-config.png' });

  const apiPanel = await page.locator('.settings-modal').innerText();
  expect(apiPanel).toContain('qianfan');
  expect(apiPanel).toContain('deepseek-v4.1-flash');

  // 关闭设置
  await page.locator('.settings-modal button[title="关闭"], .settings-close-btn').first().click().catch(async () => {
    await page.keyboard.press('Escape');
  });
  await page.waitForTimeout(800);
  await page.locator('.sidebar-header-close-btn').click();
  await page.waitForTimeout(600);

  // ---- 2. 进入 VRM 沉浸模式 ----
  await page.locator('.cf-top-right-btns .cf-btn').click();
  await page.locator('.ec-layout').waitFor({ state: 'visible', timeout: 30_000 });
  // 等 VRM 模型加载
  await page.waitForTimeout(6000);
  await page.screenshot({ path: 'shots/vrm-2-idle.png' });

  // ---- 3. 在 VRM 界面提问 ----
  const question = '用一句话介绍你自己';
  await page.locator('.chat-input-textarea').fill(question);
  await page.locator('.chat-input-send-btn').click();

  // 等助手气泡出现真实内容（LLM + 逐句 TTS + FDM，CPU 推理较慢）。
  // 气泡有自动消失计时器，所以必须在轮询里顺手把文本抓下来，
  // 不能断言完再 innerText（那时气泡可能已被移除）。
  const assistantBubble = page.locator('.ec-bubbles-top .ec-bubble-content').last();
  let reply = '';
  await expect
    .poll(
      async () => {
        const count = await assistantBubble.count();
        if (count === 0) return '';
        const text = (await assistantBubble.innerText().catch(() => '')).trim();
        if (text && !text.includes('思考中')) {
          reply = text;
          return text;
        }
        return '';
      },
      { timeout: 180_000, intervals: [500] },
    )
    .not.toBe('');

  console.log('VRM_REPLY:', reply);
  expect(reply).not.toContain('思考中');
  expect(reply.length).toBeGreaterThan(2);

  // 截图：若气泡已淡出，重新触发一次以留下画面（不阻塞断言）
  if ((await assistantBubble.count()) === 0) {
    await page.locator('.chat-input-textarea').fill('再说一次');
    await page.locator('.chat-input-send-btn').click();
    await page.waitForTimeout(8000);
  }
  await page.screenshot({ path: 'shots/vrm-3-answer.png' });

  // ---- 4. 打开聊天记录面板，确认问答已入库 ----
  await page.locator('.ec-top-right-btns .ec-btn').last().click();
  await expect(page.locator('.ec-chat-panel')).toHaveClass(/open/, { timeout: 8000 });
  await page.waitForTimeout(1200);
  // 历史面板是常驻列表（不像气泡会消失），用它做最终断言更稳
  await expect
    .poll(async () => page.locator('.ec-chat-messages').innerText(), { timeout: 20_000 })
    .toContain(question);
  const history = await page.locator('.ec-chat-messages').innerText();
  console.log('HISTORY_LEN:', history.length);
  await page.screenshot({ path: 'shots/vrm-4-history.png' });

  expect(history).toContain(question);
});
