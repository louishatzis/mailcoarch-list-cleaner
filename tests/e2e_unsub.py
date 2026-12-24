import subprocess,time,json,urllib.request
from playwright.sync_api import sync_playwright
import os
srv=subprocess.Popen(['node','tests/e2e_server.mjs'],env={**os.environ,'UNS_TEST':'1'});time.sleep(2)
try:
  with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox']);pg=b.new_page()
    pg.on('dialog',lambda d:d.accept())
    pg.goto('http://127.0.0.1:4500/');pg.fill('#pw','pw');pg.click('#go');pg.wait_for_selector('#uns',state='visible')
    pg.fill('#unsPaste','Email Reason\nBob@Example.gr Hard bounce Reactivate\nnobody@x.gr Hard bounce');pg.click('#unsFind');pg.wait_for_function("document.getElementById('unsMsg').textContent.length>40 && !document.getElementById('unsMsg').textContent.startsWith('Reading')")
    print(pg.inner_text('#unsMsg'))
    log=json.load(urllib.request.urlopen('http://127.0.0.1:4500/__log'))
    assert not [l for l in log if '/unsubscribe' in l], 'must not unsubscribe before the button'
    assert '1 people' in pg.inner_text('#unsMsg')
    pg.click('#unsGo');pg.wait_for_function("document.getElementById('unsMsg').textContent.startsWith('Done')")
    print(pg.inner_text('#unsMsg'))
    log=json.load(urllib.request.urlopen('http://127.0.0.1:4500/__log'))
    posts=[l for l in log if l.startswith('POST') and '/unsubscribe' in l]
    print(posts); assert len(posts)==1
    print('PASS')
finally: srv.kill()
