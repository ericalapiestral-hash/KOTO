"""Browser smoke test with MOCK translation server; not a model quality benchmark.
Requires Python playwright and Chromium. Run from any directory.
"""
import json, sys, tempfile, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
KEY='test-key-123'
class Mock(BaseHTTPRequestHandler):
    def log_message(self,*_): pass
    def send_json(self,data,status=200):
        body=json.dumps(data,ensure_ascii=False).encode('utf-8');self.send_response(status)
        self.send_header('Content-Type','application/json');self.send_header('Content-Length',str(len(body)))
        self.send_header('Access-Control-Allow-Origin','*');self.end_headers();self.wfile.write(body)
    def do_OPTIONS(self):
        self.send_response(204);self.send_header('Access-Control-Allow-Origin','*');self.send_header('Access-Control-Allow-Methods','GET,POST,OPTIONS');self.send_header('Access-Control-Allow-Headers','Authorization,Content-Type');self.end_headers()
    def do_GET(self):
        if self.headers.get('Authorization')!='Bearer '+KEY:self.send_json({},401);return
        assert self.path=='/v1/models';self.send_json({'data':[{'id':'mock-hymt3'}]})
    def do_POST(self):
        if self.headers.get('Authorization')!='Bearer '+KEY:self.send_json({},401);return
        assert self.path=='/v1/chat/completions'
        payload=json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        prompt=payload['messages'][0]['content']
        text='안녕하세요' if 'Japanese into Korean' in prompt else 'こんにちは'
        self.send_json({'choices':[{'message':{'content':text},'finish_reason':'stop'}]})
def verify_dom(ctx):
    ext = ROOT / 'extension'
    fixture=ctx.new_page();fixture.set_content('<html lang="ja"><body><p id="p">こんにちは <a id="link" href="https://example.com">世界</a><span style="display:none">非表示</span><span style="visibility:hidden">不可視</span><span inert>非操作</span></p><p hidden>隠しテキスト</p><textarea>翻訳しない</textarea><p id="edit">更新前です</p><p lang="ko">한국어</p></body></html>')
    fixture.add_script_tag(path=str(ext/'page.js'))
    data=fixture.evaluate("__kotoPage.collect('ja',80)")
    assert len(data['items'])==3,data
    item=data['items'][0]; assert item['text']=='こんにちは '
    assert item['context']=='世界',item
    assert fixture.evaluate('([id,text])=>__kotoPage.apply(id,text,"<b>안녕하세요</b> ")',[item['id'],item['text']])
    assert fixture.locator('#p').text_content().startswith('<b>안녕하세요</b> ')
    assert fixture.locator('#p b').count()==0
    assert fixture.locator('#link').get_attribute('href')=='https://example.com'
    stale=next(i for i in data['items'] if i['text']=='更新前です')
    fixture.evaluate("document.querySelector('#edit').textContent='更新後です'")
    assert not fixture.evaluate('([id,text])=>__kotoPage.apply(id,text,"업데이트")',[stale['id'],stale['text']])
    assert fixture.evaluate('__kotoPage.restore()')['restored']==1
    assert fixture.locator('#p').text_content()=='こんにちは 世界非表示不可視非操作'
    assert fixture.locator('#edit').text_content()=='更新後です'
    print('PASS: DOM collection, hidden/input exclusion, safe text replacement, stale node protection, original restoration')
    fixture.evaluate("__kotoPage.setDisplay('both')")
    fixture.evaluate("window.initialRevision = __kotoPage.watchChanges()")
    fixture.evaluate("document.body.insertAdjacentHTML('beforeend', '<p id=dynamic>新しい投稿です</p>')")
    fixture.wait_for_function("__kotoPage.watchChanges() > window.initialRevision")
    dynamic = next(item for item in fixture.evaluate("__kotoPage.collect('ja',80)")['items'] if item['text']=='新しい投稿です')
    assert fixture.evaluate('([id,text])=>__kotoPage.apply(id,text,"새 게시글입니다")',[dynamic['id'],dynamic['text']])
    assert fixture.locator('#dynamic').text_content()=='新しい投稿です 〔새 게시글입니다〕'
    fixture.evaluate("__kotoPage.setDisplay('translation')")
    assert fixture.locator('#dynamic').text_content()=='새 게시글입니다'
    assert fixture.evaluate('__kotoPage.restore()')['restored']==1
    assert fixture.locator('#dynamic').text_content()=='新しい投稿です'
    print('PASS: new content, dual display, live display switch, and restoration')

if '--dom-only' in sys.argv:
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path='/usr/bin/chromium', headless=True, args=['--no-sandbox'])
        verify_dom(browser)
        browser.close()
    sys.exit(0)

server=ThreadingHTTPServer(('127.0.0.1',8765),Mock)
threading.Thread(target=server.serve_forever,daemon=True).start()
try:
    with sync_playwright() as p, tempfile.TemporaryDirectory() as profile:
        ext=ROOT/'extension'
        ctx=p.chromium.launch_persistent_context(profile,executable_path='/usr/bin/chromium',headless=False,ignore_default_args=['--disable-extensions'],args=['--no-sandbox',f'--disable-extensions-except={ext}',f'--load-extension={ext}'])
        worker=ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event('serviceworker',timeout=7000)
        ext_id=worker.url.split('/')[2]
        page=ctx.new_page(); page.goto(f'chrome-extension://{ext_id}/panel.html')
        page.locator('#key').fill(KEY);page.locator('#connect').click()
        page.wait_for_function("document.querySelector('#engine').textContent.includes('mock-hymt3')")
        page.locator('#source').fill('こんにちは');page.locator('#translate').click()
        page.wait_for_function("document.querySelector('#result').value === '안녕하세요'")
        page.locator('#source').fill('안녕하세요');page.locator('#translate').click()
        page.wait_for_function("document.querySelector('#result').value === 'こんにちは'")
        print('PASS: installed extension panel, local authenticated HTTP, Japanese→Korean and Korean→Japanese (mock)')
        verify_dom(ctx)
        ctx.close()
finally:
    server.shutdown();server.server_close()
