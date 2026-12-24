import os,subprocess,time
from playwright.sync_api import sync_playwright
open('/tmp/list2.csv','w').write('Email,First Name\nanna@example.gr,Anna\nnew1@example.gr,Nia\nNEW2@example.gr,Nik\ninfo@newfirm.gr,\nbad@@x,\nnew1@example.gr,Dup\nsales@shop.gr,\ntim@gmial.com,Tim\n')
srv=subprocess.Popen(['node','tests/e2e_server.mjs'],env={**os.environ,'NO_REACHER':'1'}); time.sleep(1.5)
try:
  with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox']); pg=b.new_page(viewport={'width':1100,'height':900}); errs=[]
    pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('dialog',lambda d:d.accept())
    pg.goto('http://127.0.0.1:4500/'); pg.click('#pw'); pg.keyboard.type('pw'); pg.keyboard.press('Enter'); pg.wait_for_selector('#s1:not(.hide)')
    pg.check('input[value=csv]'); pg.set_input_files('#csvfile','/tmp/list2.csv'); pg.click('#load'); pg.wait_for_selector('#map:not(.hide)'); pg.click('#mapOk'); pg.wait_for_selector('#prev:not(.hide)'); pg.click('#prevOk'); pg.wait_for_selector('#s2:not(.hide)')
    print('note ->',pg.inner_text('#reachNote')); print('run button disabled ->',pg.is_disabled('#run'))
    print('plan (roles excluded) ->',pg.inner_text('#planStats').replace('\n',' '))
    pg.select_option('#revFilter','role address'); pg.check('#selAll'); print('count ->',pg.inner_text('#selCnt')); pg.click('#actGo'); print('no action ->',pg.inner_text('#actMsg')); pg.select_option('#actSel','include'); pg.click('#actGo')
    print('after including role addresses ->',pg.inner_text('#planStats').replace('\n',' '))
    pg.select_option('#revFilter',''); pg.fill('#revSearch','tim@'); pg.check('#selAll'); pg.select_option('#actSel','fix'); pg.click('#actGo')
    print('after fixing typo ->',pg.inner_text('#planStats').replace('\n',' ')); pg.screenshot(path='/home/claude/work/e2e_review.png',full_page=True)
    pg.fill('#revSearch','');pg.select_option('#revFilter','');pg.click('#selNone');print('after clear ->',pg.inner_text('#selCnt'));pg.click('#actGo');print('none selected ->',pg.inner_text('#actMsg'));pg.click('#rev tr[data-k]');print('row click ->',pg.inner_text('#selCnt'));pg.click('#selNone')
    pg.fill('#revSearch',''); pg.select_option('#revFilter',''); print('table rows ->',pg.eval_on_selector_all('#rev tr','e=>e.length'),'| statuses:',pg.eval_on_selector_all('#rev tr','els=>els.map(e=>e.children[1].innerText+": "+e.children[4].innerText.trim())'))
    pg.click('#addNew'); pg.wait_for_selector('#dlg3[open]'); pg.click('#yes3'); pg.wait_for_function("document.getElementById('applyMsg').textContent.startsWith('Done')"); print('add ->',pg.inner_text('#applyMsg')); print('errors:',errs); b.close()
  import json,urllib.request
  print('\n'.join(__import__('re').findall(r'"email":"[^"]+"',' '.join(l for l in json.loads(urllib.request.urlopen('http://127.0.0.1:4500/__log').read()) if l.startswith('POST /api/email-lists')))))
finally: srv.terminate()
