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
Image.new('RGB',(360,260),'red').save('test.png')
Image.new('RGB',(240,400),'blue').save('test.jpg')
d=fitz.open();p=d.new_page(width=400,height=500);p.insert_text((40,65),'Private note',fontsize=24);p=d.new_page(width=400,height=500);p.insert_text((40,65),'Page Two',fontsize=24);d.save('tiny.pdf')
d=fitz.open();p=d.new_page();io1=io.BytesIO();Image.effect_noise((1400,1800),60).save(io1,'PNG');p.insert_image(p.rect,stream=io1.getvalue());d.save('large.pdf')
with sync_playwright() as a:
 b=a.chromium.launch(executable_path=os.environ.get('CHROMIUM'))
 p=b.new_page(viewport={'width':360,'height':760})
 p.set_default_timeout(12000)
 p.on('pageerror',lambda e:print('JS error',e))
 p.on('console',lambda m:print(m.text[:100]) if m.type=='error' else None)
 p.add_init_script('window.Studio={write(s,ext){window.output=s;window.ext=ext;return true},save(s){window.output=s;return true}}')
 def go(job,file='tiny.pdf'):
  p.goto(f'http://127.0.0.1:{server.server_port}/')
  p.wait_for_timeout(200)
  if job=='photos':p.click('#home [data-job=photos]')
  else:
   with p.expect_file_chooser() as picker:p.click('#home [data-job='+job+']')
   picker.value.set_files(file)
  p.wait_for_selector('#studio')
  p.wait_for_timeout(350)
 def save(ext='pdf'):
  p.evaluate('window.output=null')
  p.click('#run')
  for i in range(100):
   p.wait_for_timeout(160)
   if p.evaluate('!!window.output'):break
   if not p.evaluate("document.querySelector('#studio').inert"):break
  print('save',p.inner_text('#progress'))
  assert 'NaN' not in p.inner_text('#progress')
  assert p.evaluate('!!window.output') and p.evaluate('window.ext')==ext
  return base64.b64decode(p.evaluate('window.output'))
 def drag(sel,x,y,w,h):
  p.locator(sel).scroll_into_view_if_needed()
  p.wait_for_timeout(200)
  r=p.locator(sel).bounding_box()
  p.mouse.move(r['x']+x*r['width'],r['y']+y*r['height']);p.mouse.down()
  p.mouse.move(r['x']+(x+w)*r['width'],r['y']+(y+h)*r['height'],steps=7);p.mouse.up()
 go('protect')
 p.fill('#password','Examples.1234');p.fill('#confirm','Examples.1234')
 protected=save();open('protected.pdf','wb').write(protected)
 lock=fitz.open('protected.pdf')
 assert lock.needs_pass and not lock.authenticate('wrong') and lock.authenticate('Examples.1234')
 print(lock.metadata['encryption'])
 p.reload();p.set_input_files('#open','protected.pdf');p.fill('#openPass','Examples.1234');p.click('#readLocked');p.wait_for_selector('.ink');print('Password passed')
 go('compress');optimized=save();assert 'Private note' in fitz.open(stream=optimized,filetype='pdf')[0].get_text()
 go('compress','large.pdf');p.select_option('#quality','low')
 small=save();assert len(small)<os.stat('large.pdf').st_size and len(fitz.open(stream=small,filetype='pdf'))==1
 go('export')
 for fmt in ['png','jpeg']:
  p.select_option('#format',fmt)
  image=Image.open(io.BytesIO(save('jpg' if fmt=='jpeg' else 'png')))
  print(image.format,image.size);assert image.format==fmt.upper()
 go('photos');p.set_input_files('#photos',['test.png','test.jpg']);p.click('#photoList .row:first-child button:nth-child(3)')
 photos=fitz.open(stream=save(),filetype='pdf');assert len(photos)==2 and photos[0].rect.height>photos[0].rect.width
 print('Images passed')
 go('sign')
 drag('#pad',.2,.3,.5,.5);drag('#proof',.15,.25,.45,.13)
 print(p.inner_text('#edits'))
 p.click('[data-edit=text]');p.fill('#caption','New line');drag('#proof',.1,.45,.5,.08)
 p.click('[data-edit=image]');p.set_input_files('#insert','test.png');p.wait_for_timeout(500);drag('#proof',.1,.60,.3,.2)
 mixed=fitz.open(stream=save(),filetype='pdf');assert 'Page Two' in mixed[1].get_text()
 p.click('[data-edit=redact]');drag('#proof',.04,.04,.7,.14)
 print(p.inner_text('#edits'));p.screenshot(path='proof.png')
 assert p.inner_text('#edits').startswith('4')
 clean=save();d=fitz.open(stream=clean,filetype='pdf')
 assert len(d)==2 and not any(pg.get_text() for pg in d) and b'Private note' not in clean
 px=d[0].get_pixmap()
 print(px.pixel(65,60),px.pixel(100,350));assert px.pixel(65,60)==(0,0,0) and px.pixel(100,350)[0]>230 and px.pixel(100,350)[1]<10
 print('All passed')
