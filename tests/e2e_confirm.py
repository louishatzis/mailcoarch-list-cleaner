import subprocess,time,json,urllib.request
from playwright.sync_api import sync_playwright
srv=subprocess.Popen(['node','tests/e2e_server.mjs']);time.sleep(2)
try:
  with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox']);pg=b.new_page()
    pg.on('dialog',lambda d:d.accept())
    pg.goto('http://127.0.0.1:4500/');pg.fill('#pw','pw');pg.click('#go');pg.wait_for_selector('#conf',state='visible')
    pg.click('#confCount');pg.wait_for_function("document.getElementById('confMsg').textContent.includes('2 people')")
    pg.click('#confAll');pg.wait_for_function("document.getElementById('confMsg').textContent.startsWith('Done')")
    print(pg.inner_text('#confMsg'))
    log=json.load(urllib.request.urlopen('http://127.0.0.1:4500/__log'))
    posts=[l for l in log if '/confirm' in l and l.startswith('POST')]
    print(posts)
    assert len(posts)==1 and '222222222221' in posts[0], posts
    assert '1 confirmed, 1 skipped' in pg.inner_text('#confMsg')
    print('PASS')
finally: srv.kill()
