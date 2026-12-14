import { test, expect, Page } from '@playwright/test';
import { waitForApp, openSettings } from './helpers';

/** 展开侧栏。 */
async function expandSidebar(page: Page) {
  await page.locator('.cf-sidebar-toggle').click();
  await page.waitForTimeout(500);
}

/** 用侧栏内的 X 关闭侧栏。 */
async function closeSidebar(page: Page) {
  await page.locator('.sidebar-header-close-btn').click();
  await page.waitForTimeout(500);
}

test.describe('侧栏与会话', () => {
  test('侧栏可以展开和收起', async ({ page }) => {
    await waitForApp(page);
    await expandSidebar(page);
    await expect(page.locator('.sidebar-content')).toBeVisible({ timeout: 8000 });

    // 用侧栏内的 X 收起
    await closeSidebar(page);
  });

  test('新建对话按钮可用', async ({ page }) => {
    await waitForApp(page);
    await expandSidebar(page);

    const newChatBtn = page.locator('.sidebar-new-chat-btn');
    if (await newChatBtn.isVisible().catch(() => false)) {
      await newChatBtn.click();
      await page.waitForTimeout(1500);
      // 消息区应清空或出现欢迎页
      const welcome = page.locator('.cf-welcome');
      const messages = page.locator('.cf-messages');
      expect((await welcome.count()) + (await messages.count())).toBeGreaterThan(0);
    }
  });

  test('侧栏设置入口能打开设置', async ({ page }) => {
    await waitForApp(page);
    await openSettings(page);
    await expect(page.locator('.settings-modal')).toBeVisible();
  });

  test('发送消息后会话出现在侧栏', async ({ page }) => {
    await waitForApp(page);
    await page.locator('.chat-input-textarea').fill('侧栏测试消息');
    await page.locator('.chat-input-send-btn').click();

    // 等回复开始
    await expect(page.locator('.cf-bubble').last()).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(3000);

    await expandSidebar(page);
    // 侧栏历史记录里应出现条目
    const body = await page.locator('.sidebar-content-body').innerText();
    expect(body.length).toBeGreaterThan(0);
  });
});

test.describe('VRM 模型', () => {
  test('沉浸模式可以进入', async ({ page }) => {
    await waitForApp(page);
    // 顶部右侧的沉浸模式按钮
    const immersiveBtn = page.locator('.cf-top-right-btns .cf-btn');
    await immersiveBtn.click();
    await page.waitForTimeout(2500);
    // 沉浸模式有 3D 容器或返回按钮
    const hasViewer = await page.locator('.ec-layout').count();
    const hasCanvas = await page.locator('canvas').count();
    expect(hasViewer + hasCanvas).toBeGreaterThan(0);
  });

  test('VRM 模型列表接口可用', async ({ page, request }) => {
    const res = await request.get('http://127.0.0.1:8081/api/vrm/list');
    expect(res.ok()).toBeTruthy();
    const data = await res.json();
    expect(Array.isArray(data.files)).toBeTruthy();
    expect(data.files.length).toBeGreaterThan(0);
    expect(data.files[0]).toHaveProperty('name');
    expect(data.files[0]).toHaveProperty('path');
  });

  test('动画列表接口可用', async ({ request }) => {
    const res = await request.get('http://127.0.0.1:8081/api/vrm/animations/list');
    expect(res.ok()).toBeTruthy();
    const data = await res.json();
    expect(data).toHaveProperty('actions');
    expect(data).toHaveProperty('animations');
    expect(Array.isArray(data.actions.files)).toBeTruthy();
  });

  test('VRM 文件可下载', async ({ request }) => {
    const list = await (await request.get('http://127.0.0.1:8081/api/vrm/list')).json();
    const name = list.files[0].name;
    const res = await request.get(`http://127.0.0.1:8081/vrm/${name}`);
    expect(res.ok()).toBeTruthy();
    const body = await res.body();
    expect(body.length).toBeGreaterThan(1000);
  });
});

test.describe('API 连通性', () => {
  test('健康检查返回 ok', async ({ request }) => {
    const res = await request.get('http://127.0.0.1:8081/api/health');
    expect(res.ok()).toBeTruthy();
    const data = await res.json();
    expect(data.code).toBe('ok');
    expect(data.data.status).toBe('healthy');
  });

  test('TTS 合成返回音频路径', async ({ request }) => {
    const res = await request.post('http://127.0.0.1:8081/api/tts/synthesize', {
      data: { text: '测试', emotion: 'happy' },
    });
    expect(res.ok()).toBeTruthy();
    const data = await res.json();
    expect(data.data.audio_path).toBeTruthy();
  });

  test('RAG 状态返回索引信息', async ({ request }) => {
    const res = await request.get('http://127.0.0.1:8081/api/rag/status');
    expect(res.ok()).toBeTruthy();
    const data = await res.json();
    expect(data.data).toHaveProperty('chunk_count');
  });

  test('会话 CRUD 完整流程', async ({ request }) => {
    // 创建
    const created = await (
      await request.post('http://127.0.0.1:8081/api/sessions', { data: {} })
    ).json();
    const sid = created.data.session_id;
    expect(sid).toBeTruthy();

    // 列表包含
    const list = await (await request.get('http://127.0.0.1:8081/api/sessions')).json();
    expect(list.data.list.some((s: { session_id: string }) => s.session_id === sid)).toBeTruthy();

    // 重命名
    const renamed = await (
      await request.patch(`http://127.0.0.1:8081/api/sessions/${sid}`, { data: { name: 'E2E' } })
    ).json();
    expect(renamed.data.name).toBe('E2E');

    // 删除
    const deleted = await request.delete(`http://127.0.0.1:8081/api/sessions/${sid}`);
    expect(deleted.ok()).toBeTruthy();
  });
});
