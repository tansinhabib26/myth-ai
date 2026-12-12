// Browser check + README screenshots. Run `npm run build && npx vite preview` first, then `node e2e/browser-check.cjs`.
// All AI providers and Wikipedia are mocked, so no keys or network are needed.
const { chromium, devices } = require('playwright');
const URL = process.env.MYTH_URL || 'http://localhost:4173/';
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 860 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  // Fake Wikipedia so the demo works offline in this sandbox.
  await ctx.route('https://en.wikipedia.org/**', (r) => r.fulfill({ json: { query: { pages: { 1: { index: 1, title: 'Alan Turing', extract: 'Alan Mathison Turing (1912–1954) was an English mathematician and computer scientist, widely considered the father of theoretical computer science.', fullurl: 'https://en.wikipedia.org/wiki/Alan_Turing' } } } } }));

  await page.goto(URL);
  await page.screenshot({ path: 'docs/01-home.png' });
  await page.getByRole('button', { name: 'Trace' }).click();
  for (const q of ['What is (18.5 * 4) ^ 2 / 3?', 'Who was Alan Turing?', 'Remember that my demo is on Friday', 'What time is it in Helsinki?']) {
    await page.fill('textarea', q);
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => !document.querySelector('.typing'), null, { timeout: 10000 });
  }
  const text = await page.locator('.messages').innerText();
  console.log('calc ok', text.includes('1825.33333333'), 'turing ok', text.includes('father of theoretical'), 'note ok', /saved that note/.test(text), 'time ok', /Europe\/Helsinki/.test(text));
  await page.screenshot({ path: 'docs/02-agent-trace.png' });

  // Mock Claude: first a tool call, then a final answer. Check request shape.
  let claudeBodies = [];
  await ctx.route('https://api.anthropic.com/**', async (r) => {
    const body = JSON.parse(r.request().postData());
    claudeBodies.push({ body, headers: r.request().headers() });
    const hasResult = body.messages.some((m) => Array.isArray(m.content) && m.content.some((b) => b.type === 'tool_result'));
    const content = hasResult
      ? [{ type: 'thinking', thinking: '', signature: 's2' }, { type: 'text', text: '17% of 2,340 is **397.8**.' }]
      : [{ type: 'thinking', thinking: '', signature: 's1' }, { type: 'text', text: 'I will compute it.' }, { type: 'tool_use', id: 'toolu_01', name: 'calculator', input: { expression: '0.17 * 2340' } }];
    await r.fulfill({ json: { id: 'msg_1', type: 'message', role: 'assistant', model: body.model, content, stop_reason: hasResult ? 'end_turn' : 'tool_use', stop_sequence: null, usage: { input_tokens: 10, output_tokens: 10 } } });
  });
  await ctx.route('https://api.openai.com/**', async (r) => {
    const body = JSON.parse(r.request().postData());
    const hasResult = body.messages.some((m) => m.role === 'tool');
    await r.fulfill({ json: { choices: [{ finish_reason: hasResult ? 'stop' : 'tool_calls', message: hasResult ? { content: 'That comes to 397.8.' } : { content: null, tool_calls: [{ id: 'call_a', type: 'function', function: { name: 'calculator', arguments: '{"expression":"2340*0.17"}' } }] } }] } });
  });
  await ctx.route('https://generativelanguage.googleapis.com/**', async (r) => {
    const body = JSON.parse(r.request().postData());
    const hasResult = body.contents.some((c) => c.parts.some((p) => p.functionResponse));
    await r.fulfill({ json: { candidates: [{ finishReason: 'STOP', content: { role: 'model', parts: hasResult ? [{ text: '17% of 2340 = 397.8' }] : [{ functionCall: { name: 'calculator', args: { expression: '2340 * 17 / 100' } }, thoughtSignature: 'abc' }] } }] } });
  });
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('myth.settings'));
    s.configs.anthropic.apiKey = 'sk-ant-test'; s.configs.openai.apiKey = 'sk-test'; s.configs.gemini.apiKey = 'g-test';
    s.active = 'anthropic';
    localStorage.setItem('myth.settings', JSON.stringify(s));
  });
  await page.reload();
  await page.getByRole('button', { name: 'Trace' }).click();
  await page.fill('textarea', 'What is 17% of 2,340?');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => !document.querySelector('.typing'), null, { timeout: 10000 });
  console.log('claude answer', (await page.locator('.messages').innerText()).includes('397.8'));
  const second = claudeBodies[1].body;
  console.log('claude req', JSON.stringify({ model: second.model, thinking: second.thinking, effort: second.output_config, fallbacks: second.fallbacks, beta: claudeBodies[1].headers['anthropic-beta'], replayedThinking: second.messages[1].content[0].type, tool: second.tools[0].name }));
  await page.screenshot({ path: 'docs/03-claude-trace.png' });

  await page.getByRole('button', { name: 'Compare' }).click();
  await page.fill('textarea', 'What is 17% of 2,340?');
  await page.getByRole('button', { name: 'Compare', exact: true }).last().click();
  await page.waitForFunction(() => !document.querySelector('.card.running'), null, { timeout: 10000 });
  console.log('compare cards', await page.locator('.card').count(), (await page.locator('.cards').innerText()).replace(/\n/g, ' | '));
  await page.screenshot({ path: 'docs/04-compare.png' });

  await page.getByRole('button', { name: 'Settings' }).click();
  await page.screenshot({ path: 'docs/05-settings.png' });

  // Phone
  const phone = await browser.newContext({ ...devices['iPhone 15 Pro'] });
  await phone.route('https://en.wikipedia.org/**', (r) => r.fulfill({ json: { query: { pages: {} } } }));
  const p2 = await phone.newPage();
  await p2.goto(URL);
  await p2.fill('textarea', 'What is sqrt(2) * 10?');
  await p2.keyboard.press('Enter');
  await p2.waitForFunction(() => !document.querySelector('.typing'), null, { timeout: 10000 });
  await p2.getByRole('button', { name: 'Trace' }).click();
  await p2.screenshot({ path: 'docs/06-phone.png' });
  console.log('errors', errors);
  await browser.close();
})();
