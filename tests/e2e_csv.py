import json,subprocess,time,urllib.request
from playwright.sync_api import sync_playwright
open('/tmp/list.csv','w').write('Email,First Name,Last Name,City,Phone\nanna@example.gr,Anna,A,Athens,111\nold@example.gr,Old,Unsub,Athens,222\nblocked@example.gr,Bl,Ocked,Paris,333\nnew1@example.gr,Nia,One,Αθήνα,444\nNEW2@example.gr,Nik,Two,London,555\nbad@@x,,,,\nnew1@example.gr,Dup,,,\ngone2@example.gr,Go,Ne,Rome,666\ninfo@newfirm.gr,,,,\n')
srv=subprocess.Popen(['node','tests/e2e_server.mjs']); time.sleep(1.5)
try:
  with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox']); pg=b.new_page(viewport={'width':1100,'height':900}); errs=[]
    pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('dialog',lambda d:d.accept())
    pg.goto('http://127.0.0.1:4500/'); pg.click('#pw'); pg.keyboard.type('pw'); pg.keyboard.press('Enter'); pg.wait_for_selector('#s1:not(.hide)')
    pg.check('input[value=csv]'); pg.set_input_files('#csvfile','/tmp/list.csv'); pg.click('#load'); pg.wait_for_selector('#map:not(.hide)')
    print('guess ->',pg.eval_on_selector_all('#mapRows select.role','els=>els.map(e=>e.value)'))
    pg.select_option('#mapRows select[data-i="3"]','tag'); print('note ->',pg.inner_text('#mapMsg'))
    pg.screenshot(path='/home/claude/work/e2e_map.png',full_page=True)
    pg.click('#mapOk'); pg.wait_for_selector('#prev:not(.hide)')
    print('preview header ->',pg.eval_on_selector_all('#prevTable th','els=>els.map(e=>e.innerText.replace(/\\n/g," / "))'))
    print('preview rows ->',pg.eval_on_selector_all('#prevTable tbody tr','els=>els.length'),'| first row:',pg.eval_on_selector('#prevTable tbody tr','e=>e.innerText.replace(/\\t/g," | ")'))
    assert not pg.is_visible('#s2'); pg.screenshot(path='/home/claude/work/e2e_prev.png',full_page=True)
    pg.click('#prevBack'); pg.wait_for_selector('#map:not(.hide)'); pg.click('#mapOk'); pg.wait_for_selector('#prev:not(.hide)')
    pg.click('#prevOk'); pg.wait_for_selector('#s2:not(.hide)'); print('load ->',pg.inner_text('#loadMsg'))
    pg.click('#run'); pg.wait_for_function("document.getElementById('runMsg').textContent.startsWith('Done')"); print('run ->',pg.inner_text('#runMsg'))
    print('plan ->',pg.inner_text('#planStats').replace('\n',' ')); print('apply/suppress visible ->',pg.is_visible('#apply'),pg.is_visible('#suppress'),'| add visible ->',pg.is_visible('#addNew'))
    pg.click('#addNew'); pg.wait_for_selector('#dlg3[open]'); print('dialog ->',pg.inner_text('#dlg3Body').replace('\n',' | '))
    pg.screenshot(path='/home/claude/work/e2e_csv.png',full_page=True)
    pg.click('#yes3'); pg.wait_for_function("document.getElementById('applyMsg').textContent.startsWith('Done')"); print('add ->',pg.inner_text('#applyMsg')); print('errors:',errs); b.close()
  log=json.loads(urllib.request.urlopen('http://127.0.0.1:4500/__log').read())
  print('\n'.join(l[:210] for l in log if l.startswith('POST')))
finally: srv.terminate()
