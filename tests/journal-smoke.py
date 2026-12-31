"""Test the actual journal UI with isolated records and blocked external requests."""
import asyncio
import functools
import http.server
import json
from pathlib import Path
import os
import threading
from datetime import datetime, timedelta, timezone
from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parents[1]
KEY = 'my-starlog-spwn-note-v1' if ROOT.name == 'spwn-note' or (ROOT / 'sw.js').exists() else 'my-starlog-v1'
TODAY = (datetime.now(timezone.utc) + timedelta(hours=9)).date().isoformat()
def match(i, result, kind):
    return dict(id=f'test-{i}',date=TODAY,type=kind,opponent=f'상대{i}',race='P',myRace='Z',map='투혼',result=result,build='더블',enemyBuild='',memo='기존 복기',tags='',star=False,created=i)
DATA = dict(version=1,matches=[match(1,'W','스폰'),match(2,'L','래더'),match(3,'W','CK')],trash=[match(4,'L','연습')],settings=dict(name='테스트 사용자',race='Z',maps=['투혼'],builds=['더블']),lastBackup=None)

async def check(browser, base, width):
    ctx = await browser.new_context(viewport={'width':width,'height':900},service_workers='block')
    calls, errors = [], []
    async def route(r):
        if r.request.url.startswith(base): await r.continue_()
        else:
            if any(s in r.request.url for s in ['eloboard','workers.dev','tier-board','players.json']): calls.append(r.request.url)
            await r.abort()
    await ctx.route('**/*',route)
    await ctx.add_init_script(f"if (!localStorage.getItem({json.dumps(KEY)})) localStorage.setItem({json.dumps(KEY)}, {json.dumps(json.dumps(DATA, ensure_ascii=False))});")
    page = await ctx.new_page()
    page.on('pageerror',lambda e: errors.append(str(e)))
    page.on('dialog',lambda d: d.accept())
    await page.goto(base+'/index.html#stats')
    await page.locator('[data-journal-metric="overall"]').wait_for()
    assert '3판' in (await page.locator('[data-journal-metric="overall"] strong').inner_text()).replace(' ','')
    assert '2승 1패' in await page.locator('[data-journal-metric="overall"] small').last.inner_text()
    assert await page.locator('#nav a').count() == 3
    assert await page.locator('#nav a[href="#tiers"]').count() == 0
    assert json.loads(await page.evaluate(f'localStorage.getItem({json.dumps(KEY)})')) == DATA
    for tab in ['race','map','build','type','month','opponent']:
        await page.locator(f'[data-journal-tab="{tab}"]').click()
        assert await page.locator('[data-journal-table] tbody tr').count() > 0
    await page.locator('.journal-rival-form input').fill('상대2')
    await page.locator('.journal-rival-form button[type="submit"]').click()
    assert await page.locator('[data-journal-table] tbody tr').count() == 1
    assert '상대2' in await page.locator('[data-journal-table]').inner_text()
    await page.locator('[data-new-record]').click()
    await page.locator('#matchForm input[name="opponent"]').fill('새 기록')
    await page.locator('input[name="map"]').fill('투혼')
    await page.locator('select[name="result"]').select_option('W')
    await page.locator('textarea[name="memo"]').fill('새 피드백')
    await page.locator('#matchForm button[type="submit"]').click()
    assert '4판' in (await page.locator('[data-journal-metric="overall"] strong').inner_text()).replace(' ','')
    saved = json.loads(await page.evaluate(f'localStorage.getItem({json.dumps(KEY)})'))
    assert saved['matches'][:3] == DATA['matches'] and saved['trash'] == DATA['trash']
    assert saved['matches'][3]['memo'] == '새 피드백'
    await page.reload()
    await page.locator('[data-journal-metric="overall"]').wait_for()
    assert '4판' in (await page.locator('[data-journal-metric="overall"] strong').inner_text()).replace(' ','')
    await page.evaluate("location.hash='records'")
    await page.locator('#records.active').wait_for()
    assert await page.locator('#recordsTable tbody tr').count() == 4
    await page.evaluate("location.hash='review'")
    await page.locator('#review.active').wait_for()
    assert await page.locator('.review-card').count() == 4
    assert not calls, calls
    assert not errors, errors
    await ctx.close()

async def main():
    server = http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(http.server.SimpleHTTPRequestHandler,directory=str(ROOT)))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    try:
        async with async_playwright() as p:
            executable=os.environ.get('CHROMIUM_PATH')
            browser=await p.chromium.launch(**({'executable_path':executable} if executable else {}),args=['--no-sandbox'])
            for width in [1440,390]: await check(browser,f'http://127.0.0.1:{server.server_port}',width)
            await browser.close()
    finally: server.shutdown()
    print('Desktop/mobile: local stats, saved records, search and no external integration OK')

if __name__ == '__main__': asyncio.run(main())
