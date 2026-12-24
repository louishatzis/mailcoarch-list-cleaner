import subprocess,time,urllib.request
from playwright.sync_api import sync_playwright
open('/tmp/list_fail.csv','w').write('Email\nslow1@fine.gr\nok1@fine.gr\nok2@other.gr\n')
srv=subprocess.Popen(['node','tests/e2e_server.mjs']); time.sleep(1.5)
try:
  with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox']); errs=[]
    pg=b.new_page(viewport={'width':1100,'height':900}); pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('dialog',lambda d:d.accept())
    pg.goto('http://127.0.0.1:4500/'); pg.click('#pw'); pg.keyboard.type('pw'); pg.keyboard.press('Enter'); pg.wait_for_selector('#s1:not(.hide)')
    pg.check('input[value=csv]'); pg.set_input_files('#csvfile','/tmp/list_fail.csv'); pg.click('#load'); pg.wait_for_selector('#map:not(.hide)'); pg.click('#mapOk'); pg.wait_for_selector('#prev:not(.hide)'); pg.click('#prevOk'); pg.wait_for_selector('#s2:not(.hide)')
    pg.select_option('#giveup','10'); pg.click('#run'); pg.wait_for_function("document.getElementById('runMsg').textContent.startsWith('Done')",timeout=40000)
    print('run 1 ->',pg.inner_text('#runMsg'))
    print('stats ->',pg.inner_text('#stats').replace('\n',' '))
    print('plan ->',pg.inner_text('#planStats').replace('\n',' '),'(slow one must be not checked yet)')
    urllib.request.urlopen('http://127.0.0.1:4500/__fix')
    pg.evaluate("document.getElementById('runMsg').textContent=''"); pg.click('#run'); pg.wait_for_function("document.getElementById('runMsg').textContent.startsWith('Done')",timeout=20000)
    print('run 2 ->',pg.inner_text('#runMsg'))
    print('plan after retry ->',pg.inner_text('#planStats').replace('\n',' '))
    print('errors:',errs); b.close()
finally: srv.kill()
