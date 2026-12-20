"""Run after building the Android assets. Set CHROMIUM to use a system binary."""
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
from pathlib import Path
from threading import Thread
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright
import base64,fitz,io,os
from PIL import Image
assets=Path(__file__).resolve().parents[1]/'out'/'assets'
server=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=str(assets)))
Thread(target=server.serve_forever,daemon=True).start()
tmp=TemporaryDirectory()
os.chdir(tmp.name)
with fitz.open() as source:
    for i,title in enumerate(['Offline document scanner','Searchable English pages']):
        page=source.new_page(width=500,height=650)
        page.insert_text((45,130),title,fontsize=28)
        page.insert_text((45,200),'PDF Studio Mobile',fontsize=22)
        page.get_pixmap(matrix=fitz.Matrix(2,2)).save(f'{i}.png')
with fitz.open() as scanned:
    for i in range(2):
        page=scanned.new_page(width=500,height=650)
        page.insert_image(page.rect,filename=f'{i}.png')
        assert not page.get_text()
    scanned.save('input.pdf')

with sync_playwright() as a:
    browser=a.chromium.launch(executable_path=os.environ.get('CHROMIUM'))
    p=browser.new_page(viewport={'width':360,'height':760})
    p.set_default_timeout(30000)
    p.on('pageerror',lambda e:print('JS error',e))
    p.on('console',lambda m:print(m.type,m.text[:200]))
    p.add_init_script('window.Studio={save(s){window.output=s;return true},clearShot(){}}')
    p.goto(f'http://127.0.0.1:{server.server_port}/')
    def save(name):
        p.evaluate('window.output=null')
        p.click('#scanRun')
        p.wait_for_selector('#scanRun:enabled',timeout=100000)
        print('Scan result',p.inner_text('#scanStatus'),p.input_value('#words'))
        assert p.is_visible('#saveScan')
        p.click('#saveScan')
        p.wait_for_timeout(350)
        Path(name).write_bytes(base64.b64decode(p.evaluate('window.output')))
        return fitz.open(name)
    p.click('#newScan')
    p.set_input_files('#shot','0.png')
    p.wait_for_selector('#sheetPreview')
    p.click('#turn')
    p.wait_for_timeout(350)
    p.click('#turn');p.click('#turn');p.click('#turn')
    p.select_option('#look','grey')
    p.set_input_files('#gallery','1.png')
    p.wait_for_timeout(500)
    assert p.inner_text('#scanPage')=='2 / 2'
    result=save('searchable.pdf')
    print('Extracted:',[pg.get_text() for pg in result])
    assert len(result)==2 and 'Offline' in result[0].get_text() and 'English' in result[1].get_text()
    p.click('#close')
    p.set_input_files('#open','searchable.pdf')
    p.wait_for_selector('.sheet')
    p.click('#find');p.fill('#query','Searchable English pages');p.press('#query','Enter')
    p.click('#results button')
    assert p.input_value('#page')=='2'
    print('Reader search passed')
    p.click('#exit')
    with p.expect_file_chooser() as picker:p.click('#newOcr')
    picker.value.set_files('input.pdf')
    p.fill('#scanRange','2')
    p.click('#scanRun')
    p.click('#stopScan')
    p.wait_for_selector('#scanRun:enabled')
    assert 'cancelled' in p.inner_text('#scanStatus')
    result=save('second.pdf')
    assert len(result)==1 and 'English' in result[0].get_text()
    print('Page range passed')

    p.click('#close')
    p.click('#exit')
    p.click('#newScan')
    p.set_input_files('#gallery','0.png')
    p.wait_for_selector('#sheetPreview')
    p.uncheck('#useOcr')
    p.select_option('#look','paper')
    p.wait_for_selector('#sheetPreview:not([width="0"])')
    p.locator('#sheetPreview').evaluate("el => el.scrollIntoView({block:'center'})")
    r=p.locator('#sheetPreview').bounding_box()
    p.mouse.move(r['x']+r['width']*.08,r['y']+r['height']*.05)
    p.mouse.down()
    p.mouse.move(r['x']+r['width']*.92,r['y']+r['height']*.6)
    p.mouse.up()
    p.wait_for_selector('#sheetPreview:not([width="0"])')
    assert p.locator('#sheetPreview').evaluate('c=>c.width>c.height')
    image=save('cropped.pdf')
    assert not image[0].get_text() and image[0].rect.width>image[0].rect.height
    print('Image-only crop passed')
