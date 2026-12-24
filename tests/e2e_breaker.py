import subprocess,time
from playwright.sync_api import sync_playwright
open('/tmp/list_brk.csv','w').write('Email\n'+'\n'.join(f'slow{i}@fine{i}.gr' for i in range(12))+'\nok@fine.gr\n')
srv=subprocess.Popen(['node','tests/e2e_server.mjs']); time.sleep(1.5)
try:
  with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox']); errs=[]
    pg=b.new_page(viewport={'width':1100,'height':900}); pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('dialog',lambda d:d.accept())
    pg.goto('http://127.0.0.1:4500/'); pg.click('#pw'); pg.keyboard.type('pw'); pg.keyboard.press('Enter'); pg.wait_for_selector('#s1:not(.hide)')
    pg.check('input[value=csv]'); pg.set_input_files('#csvfile','/tmp/list_brk.csv'); pg.click('#load'); pg.wait_for_selector('#map:not(.hide)'); pg.click('#mapOk'); pg.wait_for_selector('#prev:not(.hide)'); pg.click('#prevOk'); pg.wait_for_selector('#s2:not(.hide)')
    pg.select_option('#conc','3'); pg.select_option('#giveup','10'); pg.click('#run'); pg.wait_for_function("document.getElementById('runMsg').textContent.startsWith('Stopped')",timeout=60000)
    print('message ->',pg.inner_text('#runMsg')); print('stats ->',pg.inner_text('#stats').replace('\n',' '))
    print('errors:',errs); b.close()
finally: srv.kill()
