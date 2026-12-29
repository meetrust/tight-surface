import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { chromium, firefox, webkit } from 'playwright';

const url = new URL(process.argv[2]);
assert.equal(url.protocol, 'http:');
assert.equal(url.hostname, '127.0.0.1');
const original = readFileSync(new URL('./latency.md', import.meta.url), 'utf8');
const digest = text => createHash('sha256').update(text).digest('hex');

for (const engine of [chromium, webkit, firefox]) {
  const browser = await engine.launch();
  try {
    for (const adapter of ['native', 'react']) {
      const page = await browser.newPage();
      url.searchParams.set('adapter', adapter);
      await page.goto(url.href);
      const at = id => page.locator('#' + id);
      const click = async (...ids) => {
        for (const id of ids) await at(id).click();
      };
      await page.locator('main[data-adapter]').waitFor();
      await click('start', 'deny', 'start', 'allow', 'withdraw', 'start', 'allow', 'switch');
      assert(await at('run').isDisabled());
      assert.equal(await at('calls').innerText(), '0');
      await click('open-preview');
      const changed = await at('body').textContent();
      assert.equal(Buffer.byteLength(changed), Buffer.byteLength(original));
      assert.notEqual(digest(changed), digest(original));
      await click('back', 'start', 'allow', 'run');
      await page.locator('main[data-state="检查失败"]').waitFor();
      assert((await at('actual').innerText()).includes(digest(changed)));
      assert(await at('accept').isDisabled());
      await click('switch');
      assert.equal(await at('actual').innerText(), '未检查');
      await click('start', 'allow', 'run');
      await page.locator('main[data-state="检查成功"]').waitFor();
      assert((await at('actual').innerText()).includes(digest(original)));
      await click('open-replay', 'next', 'next');
      assert(await at('accept').isDisabled());
      await click('next', 'accept');
      assert.equal(await at('decision').innerText(), '示例接受');
      await click('switch', 'history');
      assert.equal(await at('decision').innerText(), '未决定');
      assert.match(await at('events').innerText(), /检查失败/);
      assert.equal(await at('calls').innerText(), '2');
      console.log(engine.name(), browser.version(), adapter, 'PASS');
      await page.close();
    }
  } finally {
    await browser.close();
  }
}
