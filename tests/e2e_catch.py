import subprocess,time,urllib.request,json
from playwright.sync_api import sync_playwright
rows=['Email']+[f'p{i}@catchall.test' for i in range(6)]+['ok1@fine.gr','yy@yahoo.com']
open('/tmp/list_catch.csv','w').write('\n'.join(rows)+'\n')
srv=subprocess.Popen(['node','tests/e2e_server.mjs']); time.sleep(1.5)
def go(pg,skip):
    pg.goto('http://127.0.0.1:4500/'); pg.click('#pw'); pg.keyboard.type('pw'); pg.keyboard.press('Enter'); pg.wait_for_selector('#s1:not(.hide)')
    pg.check('input[value=csv]'); pg.set_input_files('#csvfile','/tmp/list_catch.csv'); pg.click('#load'); pg.wait_for_selector('#map:not(.hide)'); pg.click('#mapOk'); pg.wait_for_selector('#prev:not(.hide)'); pg.click('#prevOk'); pg.wait_for_selector('#s2:not(.hide)')
    pg.select_option('#conc','1'); pg.select_option('#giveup','10'); pg.select_option('#yahoo','Api')
    if skip: pg.check('#skipCatch')
    pg.click('#run'); pg.wait_for_function("document.getElementById('runMsg').textContent.startsWith('Done')")
    return pg.inner_text('#runMsg')
try:
  with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox']); errs=[]
    pg=b.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
    print('with skip ->',go(pg,True)); print('calls ->',urllib.request.urlopen('http://127.0.0.1:4500/__count').read().decode(),'(expected 2 catch-all probes + ok1 + yahoo = 4)')
    print('last body sent to reacher ->',urllib.request.urlopen('http://127.0.0.1:4500/__last').read().decode())
    print('stats ->',pg.inner_text('#planStats').replace('\n',' '))
    print('errors:',errs); b.close()
finally: srv.kill()
srv=subprocess.Popen(['node','tests/e2e_server.mjs']); time.sleep(1.5)
try:
  with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox']); pg=b.new_page()
    print('without skip ->',go(pg,False)); print('calls ->',urllib.request.urlopen('http://127.0.0.1:4500/__count').read().decode(),'(expected all 8)'); b.close()
finally: srv.kill()
