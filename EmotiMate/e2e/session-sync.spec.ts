import { test, expect, Page } from '@playwright/test';
import { waitForApp } from './helpers';

/** 进入沉浸模式。 */
async function enterImmersive(page: Page) {
  await page.locator('.cf-top-right-btns .cf-btn').click();
  await page.locator('.ec-layout').waitFor({ state: 'visible', timeout: 30_000 });
}

/** 返回聊天页。 */
async function backToChat(page: Page) {
  await page.locator('.ec-top-left-btns .ec-btn').nth(1).click();
  await page.locator('.cf-layout').waitFor({ state: 'visible', timeout: 30_000 });
}

/** 在聊天页发一条消息并等到真实回复。 */
async function sendAndWaitReply(page: Page, text: string, expectWord: string) {
  await page.locator('.chat-input-textarea').fill(text);
  await page.locator('.chat-input-send-btn').click();
  const bubble = page.locator('.cf-bubble').last();
  await expect(bubble).toBeVisible({ timeout: 10_000 });
  await expect(bubble).toContainText(expectWord, { timeout: 90_000 });
}

test.describe('聊天记录跨页面共享（回归）', () => {
  test('聊天页的会话在沉浸模式可见，沉浸模式的消息回到聊天页仍在', async ({ page }) => {
    test.setTimeout(240_000);
    await waitForApp(page);

    // 1) 聊天页发一条消息，产生会话
    await sendAndWaitReply(page, '回复两个字：收到', '收到');

    // 2) 进沉浸模式：侧栏历史里应能看到这个会话
    await enterImmersive(page);
    await page.locator('.ec-sidebar-toggle').click();
    await expect(page.locator('.sidebar-panel')).toHaveCSS('left', '0px', { timeout: 5000 });
    await expect(page.locator('.sidebar-session-item').first()).toBeVisible({ timeout: 10_000 });

    // 侧栏里第一条历史应为刚才的会话（名称取首条消息）
    const firstName = await page.locator('.sidebar-session-name').first().innerText();
    expect(firstName.trim().length).toBeGreaterThan(0);
    await page.locator('.sidebar-header-close-btn').click();

    // 3) 沉浸模式打开聊天记录面板，应显示同一份记录
    await page.locator('.ec-top-right-btns .ec-btn').last().click();
    await expect(page.locator('.ec-chat-panel')).toHaveClass(/open/, { timeout: 5000 });
    const panelText = await page.locator('.ec-chat-messages').innerText();
    expect(panelText).toContain('收到');
    await page.locator('.ec-chat-close').click();

    // 4) 在沉浸模式继续发消息，应写入同一会话。
    //    注意断言「助手气泡」而不是任意气泡：用户消息本身也含关键词，会假通过。
    await page.locator('.chat-input-textarea').fill('回复两个字：好的');
    await page.locator('.chat-input-send-btn').click();
    await expect(page.locator('.ec-bubbles-top .ec-bubble-content').last()).toContainText('好的', {
      timeout: 90_000,
    });

    // 5) 回聊天页：两条记录都在，且属于同一会话（不是新建的空会话）
    await backToChat(page);
    await expect(page.locator('.cf-bubble').first()).toBeVisible({ timeout: 10_000 });
    await expect
      .poll(async () => page.locator('.cf-message.assistant .cf-message-content').allInnerTexts(), {
        timeout: 30_000,
      })
      .toEqual(expect.arrayContaining([expect.stringContaining('好的')]));
    const assistantTexts = await page
      .locator('.cf-message.assistant .cf-message-content')
      .allInnerTexts();
    expect(assistantTexts.join(' ')).toContain('收到');
    expect(assistantTexts.join(' ')).toContain('好的');
  });

  test('侧栏切换会话后，聊天页显示对应会话内容', async ({ page }) => {
    test.setTimeout(240_000);
    await waitForApp(page);

    // 建两个会话
    await sendAndWaitReply(page, '回复两个字：收到', '收到');
    await page.locator('.cf-sidebar-toggle').click();
    await expect(page.locator('.sidebar-panel')).toHaveCSS('left', '0px', { timeout: 5000 });
    await page.locator('.sidebar-new-chat-btn').click();
    await page.waitForTimeout(1500);
    await page.locator('.sidebar-header-close-btn').click();

    await sendAndWaitReply(page, '回复两个字：好的', '好的');

    // 从侧栏切回第一个会话
    await page.locator('.cf-sidebar-toggle').click();
    const items = page.locator('.sidebar-session-item');
    await expect(items.first()).toBeVisible({ timeout: 10_000 });
    // 第二条（按 updated_at 倒序，第一个是「好的」会话）
    await items.nth(1).click();
    await page.waitForTimeout(2000);

    const chatText = await page.locator('.cf-messages').innerText();
    expect(chatText).toContain('收到');
    expect(chatText).not.toContain('好的');
  });
});
