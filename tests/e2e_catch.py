import subprocess,time,urllib.request
from playwright.sync_api import sync_playwright
rows=['Email']+[f'p{i}@catchall.test' for i in range(6)]+['ok1@fine.gr','yy@yahoo.com']
open('/tmp/list_catch.csv','w').write('\n'.join(rows)+'\n')
srv=subprocess.Popen(['node','tests/e2e_server.mjs']); time.sleep(1.5)
try:
  with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox']); errs=[]
    pg=b.new_page(viewport={'width':1100,'height':900}); pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('dialog',lambda d:d.accept())
    pg.goto('http://127.0.0.1:4500/'); pg.click('#pw'); pg.keyboard.type('pw'); pg.keyboard.press('Enter'); pg.wait_for_selector('#s1:not(.hide)')
    pg.check('input[value=csv]'); pg.set_input_files('#csvfile','/tmp/list_catch.csv'); pg.click('#load'); pg.wait_for_selector('#map:not(.hide)'); pg.click('#mapOk'); pg.wait_for_selector('#prev:not(.hide)'); pg.click('#prevOk'); pg.wait_for_selector('#s2:not(.hide)')
    print('skip checkbox exists ->',pg.locator('#skipCatch').count())
    pg.select_option('#conc','3'); pg.click('#run'); pg.wait_for_function("document.getElementById('runMsg').textContent.startsWith('Done')")
    print('run ->',pg.inner_text('#runMsg')); print('calls ->',urllib.request.urlopen('http://127.0.0.1:4500/__count').read().decode(),'(all 8 checked)')
    print('learned ->',pg.inner_text('#catchDom'))
    print('plan, catch-all treated as unknown ->',pg.inner_text('#planStats').replace('\n',' '))
    pg.fill('#domExc','catchall.test'); print('exclude rule ->',pg.inner_text('#planStats').replace('\n',' '))
    print('reasons ->',pg.eval_on_selector_all('#rev tr','els=>[...new Set(els.map(e=>e.children[2].innerText.trim()))]'))
    pg.fill('#search','') if False else None
    pg.fill('#revSearch','p1@'); pg.click('#rev tr[data-k]'); pg.select_option('#actSel','include'); pg.click('#actGo')
    print('one address included by hand beats the rule ->',pg.inner_text('#planStats').replace('\n',' '))
    pg.fill('#domExc',''); pg.fill('#domInc','fine.gr'); print('include rule ->',pg.inner_text('#planStats').replace('\n',' '))
    print('errors:',errs); b.close()
finally: srv.kill()
