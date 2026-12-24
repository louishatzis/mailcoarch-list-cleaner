import json,subprocess,time,urllib.request
from playwright.sync_api import sync_playwright
srv=subprocess.Popen(['node','tests/e2e_server.mjs']); time.sleep(1.5)
try:
  with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox']); pg=b.new_page(viewport={'width':1100,'height':900}); errs=[]
    pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('dialog',lambda d:d.accept())
    pg.goto('http://127.0.0.1:4500/')
    pg.click('#pw'); pg.keyboard.type('wrong'); assert pg.input_value('#pw')=='wrong','typing is blocked'; pg.click('#go'); pg.wait_for_selector('#loginErr:not(:empty)'); print('wrong pw ->',pg.inner_text('#loginErr'))
    pg.fill('#pw',''); pg.check('#showpw'); pg.click('#pw'); pg.keyboard.type(' pw '); assert pg.get_attribute('#pw','type')=='text'; pg.keyboard.press('Enter'); pg.wait_for_selector('#s1:not(.hide)')
    pg.click('#load'); pg.wait_for_selector('#s2:not(.hide)'); print('load ->',pg.inner_text('#loadMsg'))
    pg.click('#run'); pg.wait_for_function("document.getElementById('runMsg').textContent.startsWith('Done')"); print('run ->',pg.inner_text('#runMsg'))
    print('plan ->',pg.inner_text('#planStats').replace('\n',' '))
    pg.screenshot(path='/home/claude/work/e2e_page.png',full_page=True)
    pg.click('#apply'); pg.wait_for_selector('#dlg[open]'); print('dialog ->',pg.inner_text('#dlgBody').replace('\n',' | '))
    pg.click('#yes'); pg.wait_for_function("document.getElementById('applyMsg').textContent.startsWith('Done')"); print('apply ->',pg.inner_text('#applyMsg'))
    pg.click('#suppress'); pg.wait_for_selector('#dlg2[open]'); print('block dialog ->',pg.inner_text('#dlg2Body').replace('\n',' | '))
    pg.click('#yes2'); pg.wait_for_function("document.getElementById('applyMsg').textContent.startsWith('Done')"); print('block ->',pg.inner_text('#applyMsg'))
    print('page errors:',errs); b.close()
  log=json.loads(urllib.request.urlopen('http://127.0.0.1:4500/__log').read())
  print('\n'.join(l[:170] for l in log if l.split()[0] in('POST','DELETE') ))
finally: srv.terminate()
