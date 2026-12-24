import os,subprocess,time
from playwright.sync_api import sync_playwright
open('/tmp/list2.csv','w').write('Email,First Name\nanna@example.gr,Anna\nnew1@example.gr,Nia\nNEW2@example.gr,Nik\ninfo@newfirm.gr,\nbad@@x,\nnew1@example.gr,Dup\nsales@shop.gr,\n')
srv=subprocess.Popen(['node','tests/e2e_server.mjs'],env={**os.environ,'NO_REACHER':'1'}); time.sleep(1.5)
try:
  with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox']); pg=b.new_page(viewport={'width':1100,'height':900}); errs=[]
    pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('dialog',lambda d:d.accept())
    pg.goto('http://127.0.0.1:4500/'); pg.click('#pw'); pg.keyboard.type('pw'); pg.keyboard.press('Enter'); pg.wait_for_selector('#s1:not(.hide)')
    pg.check('input[value=csv]'); pg.set_input_files('#csvfile','/tmp/list2.csv'); pg.click('#load'); pg.wait_for_selector('#map:not(.hide)'); pg.click('#mapOk'); pg.wait_for_selector('#prev:not(.hide)'); pg.click('#prevOk'); pg.wait_for_selector('#s2:not(.hide)')
    print('note ->',pg.inner_text('#reachNote')); print('run button disabled ->',pg.is_disabled('#run'))
    print('plan (roles excluded) ->',pg.inner_text('#planStats').replace('\n',' '))
    pg.check('#oRole'); print('plan (roles included) ->',pg.inner_text('#planStats').replace('\n',' '))
    pg.click('#addNew'); pg.wait_for_selector('#dlg3[open]'); pg.click('#yes3'); pg.wait_for_function("document.getElementById('applyMsg').textContent.startsWith('Done')"); print('add ->',pg.inner_text('#applyMsg')); print('errors:',errs); b.close()
finally: srv.terminate()
