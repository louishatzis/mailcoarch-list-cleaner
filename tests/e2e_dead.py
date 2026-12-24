import subprocess,time,urllib.request
from playwright.sync_api import sync_playwright
rows=['Email']+[f'p{i}@deadco.test' for i in range(6)]+['ok1@fine.gr','ok2@fine.gr','ok3@fine.gr','lone@alone.test']
open('/tmp/list_dead.csv','w').write('\n'.join(rows)+'\n')
srv=subprocess.Popen(['node','tests/e2e_server.mjs']); time.sleep(1.5)
try:
  with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox']); pg=b.new_page(viewport={'width':1100,'height':900}); errs=[]
    pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('dialog',lambda d:d.accept())
    pg.goto('http://127.0.0.1:4500/'); pg.click('#pw'); pg.keyboard.type('pw'); pg.keyboard.press('Enter'); pg.wait_for_selector('#s1:not(.hide)')
    pg.check('input[value=csv]'); pg.set_input_files('#csvfile','/tmp/list_dead.csv'); pg.click('#load'); pg.wait_for_selector('#map:not(.hide)'); pg.click('#mapOk'); pg.wait_for_selector('#prev:not(.hide)'); pg.click('#prevOk'); pg.wait_for_selector('#s2:not(.hide)')
    pg.select_option('#conc','1'); pg.click('#run'); pg.wait_for_function("document.getElementById('runMsg').textContent.startsWith('Done')")
    print('run ->',pg.inner_text('#runMsg'))
    print('reacher calls ->',urllib.request.urlopen('http://127.0.0.1:4500/__count').read().decode(),'(expected 2 dead probes + 3 fine + 1 alone = 6)')
    print('mailbox not found ->',pg.inner_text('#stats').replace('\n',' '))
    pg.select_option('#revFilter','mailbox not found') if False else None
    print('errors:',errs); b.close()
finally: srv.kill()
