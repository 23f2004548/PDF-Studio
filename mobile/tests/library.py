"""Run after building the Android assets. Set CHROMIUM to use a system binary."""
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
from pathlib import Path
from threading import Thread
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright
import fitz,os,zipfile
assets=Path(__file__).resolve().parents[1]/'out'/'assets'
server=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=str(assets)))
Thread(target=server.serve_forever,daemon=True).start()
tmp=TemporaryDirectory()
os.chdir(tmp.name)
for name,lines in [('Alpha',['First','Mercury is a planet']),('Beta',['Venus']),('Gamma',['Mars'])]:
    doc=fitz.open()
    for text in lines:
        doc.new_page().insert_text((50,90),text,fontsize=24)
    doc.save(name+'.pdf')
    if name=='Gamma':
        doc.save('Locked.pdf',encryption=fitz.PDF_ENCRYPT_AES_256,user_pw='example',owner_pw='owner-secret')
with sync_playwright() as a:
    browser=a.chromium.launch(executable_path=os.environ.get('CHROMIUM'))
    p=browser.new_page(viewport={'width':360,'height':760})
    p.set_default_timeout(18000)
    p.on('pageerror',lambda e:print('JS error',e))
    p.on('console',lambda m:print(m.text[:140]) if m.type=='error' else None)
    url=f'http://127.0.0.1:{server.server_port}/'
    if os.environ.get('PREVIOUS_APK'):
        with zipfile.ZipFile(os.environ['PREVIOUS_APK']) as old:
            def prior(route):
                path=route.request.url[len(url):]
                mime='text/html' if not path else 'application/javascript' if path.endswith('.js') else 'application/octet-stream'
                route.fulfill(content_type=mime,body=old.read('assets/'+(path or 'index.html')))
            p.route(url+'**',prior)
            p.goto(url)
            p.set_input_files('#open','Alpha.pdf')
            p.wait_for_selector('.ink')
            p.click('#pin')
            p.wait_for_selector('#pin.active')
            p.click('#next')
            p.wait_for_timeout(340)
            p.unroute(url+'**')
    p.goto(url)
    p.click('#libTab')
    if not os.environ.get('PREVIOUS_APK'):
        p.set_input_files('#importFiles','Alpha.pdf')
    p.wait_for_selector('.openFile')
    assert 'Alpha.pdf' in p.inner_text('.openFile')
    p.click('.openFile');p.wait_for_selector('.ink')
    if os.environ.get('PREVIOUS_APK'):assert p.input_value('#page')=='2'
    p.click('#exit')
    print('Pin reopened')
    p.click('#addFolder');p.fill('#folderName','Physics');p.click('#saveFolder')
    p.set_input_files('#importFiles',['Beta.pdf','Beta.pdf','Locked.pdf'])
    p.wait_for_selector('.entry:nth-child(2)')
    assert p.locator('.entry').count()==2
    p.locator('.entry').filter(has_text='Beta').locator('.favorite').click()
    p.locator('.entry').filter(has_text='Beta').locator('.more').click()
    p.fill('#fileTags','Planets, Revision, planets')
    p.click('#saveMeta')
    p.click('#every');p.click('#stars')
    assert p.locator('.entry').count()==1
    p.click('#every');p.select_option('#tagList','revision')
    assert 'Beta' in p.inner_text('.entry')
    p.click('#every')
    p.fill('#libQuery','mercury')
    p.wait_for_selector('.hit')
    print(p.inner_text('.hit'))
    p.click('.openFile')
    p.wait_for_selector('.ink')
    assert p.input_value('#page')=='2'
    p.click('#exit');p.reload();p.click('#libTab')
    p.wait_for_selector('.favorite[aria-pressed=true]')
    p.select_option('#folders',label='Physics')
    assert p.locator('.entry').count()==2
    p.click('#changeFolder');p.fill('#folderName','Science');p.click('#saveFolder')
    assert p.locator('#folders option:checked').inner_text()=='Science'
    if os.environ.get('SCREEN_DIR'):p.screenshot(path=os.environ['SCREEN_DIR']+'/library16.png')
    p.click('#changeFolder');p.click('#dropFolder')
    assert p.locator('.entry').count()==3
    p.fill('#libQuery','no such text')
    p.wait_for_selector('#libStatus:text("locked or unreadable")')
    print(p.inner_text('#libStatus'))
    p.click('#every')
    p.locator('.entry').filter(has_text='Locked').locator('.more').click()
    p.click('#dropCopy');p.click('#dropCopy')
    p.wait_for_selector('.entry:nth-child(3)',state='detached')
    assert p.locator('.entry').count()==2
    for width,height in [(320,640),(760,360)]:
        p.set_viewport_size({'width':width,'height':height})
        assert p.evaluate("document.body.scrollWidth")<=width
    print('Library passed')
