import {PDFDocument} from '../ui/node_modules/pdf-lib/es/index.js'

const $=id=>document.getElementById(id)
const dialog=document.querySelector('dialog')
const pad=$('pad'), proof=$('proof')
const names={compress:'Compress PDF',protect:'Password protection',sign:'Sign PDF',text:'Edit text',image:'Insert image',redact:'Redact PDF',photos:'Photos to PDF',export:'Page to image'}
const symbols={
  compress:'M3 3l6 6M9 4v5H4M21 21l-6-6m0 5v-5h5M21 3l-6 6m0-5v5h5M3 21l6-6m0 5v-5H4',
  protect:'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 14v3',
  sign:'M3 18c5-6 12-16 7-15-4 1-7 18-1 14s4-8 5-4 4 2 7 1M3 21h18',
  text:'M4 7V4h16v3M12 4v16m-4 0h8',
  redact:'M3 5h13M3 10h18v5H3zM3 20h10',
  image:'M3 3h18v18H3zM3 17l6-6 5 5 3-3 4 4M15 7h2',
  photos:'M7 3h14v15H7zM3 7v14h14M7 14l5-5 5 5 4-3',
  export:'M10 3H4v18h16v-8M12 12l9-9m-7 0h7v7'
}
const hints={
  sign:'Draw above or upload an image. Drag a box on the page to place a visual signature. This does not certify the file.',
  text:'Enter text and drag the replacement area on the page. The new line is sized to fit the box.',
  image:'Choose a picture, then drag a box on the page to size and place it.',
  redact:'Drag over all sensitive content, including its edges. Black areas are removed from the exported image. The original still contains the information.'
}
const status=text=>{$('progress').textContent=text}
let doc,job,n,edits=[],photos=[],base,asset,draft,drag,draw,inked=false,version=0,running=false
const editing=()=>Object.hasOwn(hints,job)
const size=bytes=>bytes<1000000?Math.ceil(bytes/1000)+' KB':(bytes/1000000).toFixed(2)+' MB'
const canvas=(w,h)=>Object.assign(document.createElement('canvas'),{width:Math.ceil(w),height:Math.ceil(h)})
const blob=(c,type='image/png',quality)=>new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(Error('Could not encode page.')),type,quality))
function wipe(){
  pad.getContext('2d').clearRect(0,0,pad.width,pad.height)
  inked=false
}
function reset(){
  version++
  edits=[];photos=[];base=asset=draft=drag=draw=doc=null
  proof.width=0
  for(const id of ['caption','insert','uploadSign','password','confirm','photos'])$(id).value=''
  $('photoList').replaceChildren()
  wipe()
  status('')
}
dialog.addEventListener('close',()=>{if(!dialog.open&&!running)reset()})
dialog.addEventListener('cancel',e=>{if(running)e.preventDefault()})
export function locked(){return running}
export function connect(launch){
  for(const b of document.querySelectorAll('[data-job]')){
    const mode=b.dataset.job
    b.insertAdjacentHTML('afterbegin','<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+symbols[mode]+'"/></svg>')
    b.onclick=()=>launch(mode,b.closest('#home')!==null)
  }
}
function select(mode){
  job=mode
  document.querySelector('h2').textContent=names[job]
  for(const b of document.querySelectorAll('[data-edit]'))b.setAttribute('aria-pressed',String(b.dataset.edit===mode))
  for(const id of ['sign','image','text'])$(id+'Box').hidden=mode!==id
  $('hint').textContent=hints[mode]||''
  status('')
}
for(const b of document.querySelectorAll('[data-edit]'))b.onclick=()=>select(b.dataset.edit)
export function start(mode,source,page,bytes,panel){
  reset()
  doc=source;n=page
  panel('studio',names[mode])
  select(mode)
  $('editPages').hidden=!editing()&&job!=='export'
  $('editBox').hidden=!editing()
  for(const id of ['compress','protect','photo','export'])$(id+'Box').hidden=mode!==(id==='photo'?'photos':id)
  $('sourceSize').textContent='Original · '+size(bytes)
  $('quality').value='lossless'
  $('run').textContent=({compress:'Compress and save',protect:'Save protected copy',photos:'Create PDF',export:'Save page image'})[job]||'Save edited copy'
  if(!$('editPages').hidden)preview()
}
async function render(page,max){
  const p=await doc.getPage(page)
  const natural=p.getViewport({scale:1})
  const viewport=p.getViewport({scale:max/Math.max(natural.width,natural.height)})
  const output=canvas(viewport.width,viewport.height)
  await p.render({canvas:output,viewport,background:'white'}).promise
  return {output,natural}
}
async function preview(){
  const id=++version
  $('sheetNo').textContent=n+' / '+doc.numPages
  $('backSheet').disabled=n===1
  $('nextSheet').disabled=n===doc.numPages
  if(!editing())return
  base=null;proof.width=0
  try{
    const {output}=await render(n,1300)
    if(id!==version)return
    base=output;proof.width=base.width;proof.height=base.height
    repaint()
  }catch{if(id===version)status('Could not render the selected page.')}
}
$('backSheet').onclick=()=>{n--;preview()}
$('nextSheet').onclick=()=>{n++;preview()}
$('wipe').onclick=wipe
function point(e){
  const r=e.currentTarget.getBoundingClientRect()
  const bound=v=>Math.max(0,Math.min(1,v))
  return [bound((e.clientX-r.x)/r.width),bound((e.clientY-r.y)/r.height)]
}
pad.onpointerdown=e=>{
  if(!e.isPrimary)return
  pad.setPointerCapture(e.pointerId)
  draw=point(e)
}
pad.onpointermove=e=>{
  if(!draw||!e.isPrimary)return
  const end=point(e),c=pad.getContext('2d')
  c.lineWidth=5;c.strokeStyle='#132952';c.lineCap='round'
  c.beginPath();c.moveTo(draw[0]*pad.width,draw[1]*pad.height);c.lineTo(end[0]*pad.width,end[1]*pad.height);c.stroke()
  draw=end;inked=true
}
pad.onpointerup=pad.onpointercancel=()=>{draw=null}
function fit(c,img,x,y,w,h){
  const scale=Math.min(w/img.width,h/img.height)
  c.drawImage(img,x+(w-img.width*scale)/2,y+(h-img.height*scale)/2,img.width*scale,img.height*scale)
}
async function bitmap(file){
  if(file.size>32000000||!['image/jpeg','image/png'].includes(file.type))throw Error('Select a JPG or PNG under 32 MB.')
  const img=await createImageBitmap(file)
  const scale=Math.min(1,2200/Math.max(img.width,img.height))
  const result=canvas(img.width*scale,img.height*scale)
  result.getContext('2d').drawImage(img,0,0,result.width,result.height)
  img.close()
  return result
}
for(const id of ['insert','uploadSign'])$(id).onchange=async e=>{
  const file=e.target.files[0]
  if(!file)return
  try{
    const img=await bitmap(file)
    if(id==='insert')asset=img
    else{wipe();fit(pad.getContext('2d'),img,0,0,pad.width,pad.height);inked=true}
    $('hint').textContent='Ready. Drag a box on the page to place it.'
  }catch(err){$('hint').textContent=err.message}
  e.target.value=''
}
function paint(target,page,extra){
  const c=target.getContext('2d'),W=target.width,H=target.height
  const items=[...edits,extra].filter(a=>a?.page===page)
  // Apply opaque redactions last, before any output image is encoded.
  items.sort((a,b)=>Number(a.type==='redact')-Number(b.type==='redact'))
  for(const a of items){
    const x=a.x*W,y=a.y*H,w=a.w*W,h=a.h*H
    if(a.type==='redact'){
      c.fillStyle='black'
      c.fillRect(Math.floor(x),Math.floor(y),Math.ceil(x+w)-Math.floor(x),Math.ceil(y+h)-Math.floor(y))
    }else if(a.type==='text'){
      if(a.replace){c.fillStyle='white';c.fillRect(x,y,w,h)}
      c.fillStyle='#101010';c.textBaseline='middle';c.font=h*.85+'px sans-serif'
      c.fillText(a.text,x,y+h/2,w)
    }else fit(c,a.img,x,y,w,h)
  }
}
function repaint(){
  if(!base)return
  proof.getContext('2d').drawImage(base,0,0)
  paint(proof,n,draft)
  $('removeEdit').disabled=!edits.length
  $('edits').textContent=edits.length+(edits.length===1?' edit':' edits')+' across PDF'
}
proof.onpointerdown=e=>{
  if(!base||!e.isPrimary)return
  if((job==='sign'&&!inked)||(job==='text'&&!$('caption').value.trim())||(job==='image'&&!asset)){
    $('hint').textContent=hints[job]
    return
  }
  proof.setPointerCapture(e.pointerId)
  drag=point(e)
  draft={page:n,type:job,text:$('caption').value,replace:$('replace').checked,img:asset}
  if(job==='sign'){
    draft.img=canvas(pad.width,pad.height)
    draft.img.getContext('2d').drawImage(pad,0,0)
  }
}
proof.onpointermove=e=>{
  if(!drag||!e.isPrimary)return
  const [x,y]=point(e)
  Object.assign(draft,{x:Math.min(x,drag[0]),y:Math.min(y,drag[1]),w:Math.abs(x-drag[0]),h:Math.abs(y-drag[1])})
  repaint()
}
proof.onpointerup=e=>{
  if(!drag||!e.isPrimary)return
  proof.onpointermove(e)
  if(draft.w>.003&&draft.h>.003)edits.push(draft)
  draft=drag=null
  repaint()
}
proof.onpointercancel=()=>{draft=drag=null;repaint()}
$('removeEdit').onclick=()=>{
  const last=edits.pop()
  if(last&&last.page!==n){n=last.page;preview()}
  else repaint()
}
$('photos').onchange=e=>{photos=Array.from(e.target.files);photoList()}
function photoList(){
  $('photoList').replaceChildren()
  photos.forEach((file,i)=>{
    const row=document.createElement('div'),label=document.createElement('span')
    row.className='row';label.textContent=(i+1)+'. '+file.name
    row.append(label)
    for(const d of [-1,1,0]){
      const b=document.createElement('button')
      b.textContent=d<0?'↑':d?'↓':'×'
      b.disabled=!photos[i+d]
      b.onclick=()=>{
        if(d)photos.splice(i+d,0,photos.splice(i,1)[0])
        else photos.splice(i,1)
        photoList()
      }
      row.append(b)
    }
    $('photoList').append(row)
  })
}
async function processFile(password){
  const bytes=await doc.getData()
  const worker=new Worker('./process.js')
  try{
    return await new Promise((resolve,reject)=>{
      const fail=()=>reject(Error('Processing failed. Choose a valid, unencrypted PDF.'))
      worker.onerror=fail
      worker.onmessage=e=>e.data?.length?resolve(e.data):fail()
      worker.postMessage({bytes,password})
    })
  }finally{worker.terminate()}
}
async function build(){
  if(job==='protect'){
    const pass=$('password').value
    if(pass.trim().length<8||new TextEncoder().encode(pass).length>120||pass.startsWith('--'))throw Error('Choose a password of 8–64 characters without a leading double dash.')
    if(pass!==$('confirm').value)throw Error('The passwords do not match.')
    return processFile(pass)
  }
  if(job==='compress'&&$('quality').value==='lossless')return processFile()
  if(job==='export'){
    const {output}=await render(n,2400)
    return new Uint8Array(await (await blob(output,'image/'+$('format').value,.92)).arrayBuffer())
  }
  if(editing()&&!edits.length)throw Error('Drag a box on the page to place your first edit.')
  if(job==='photos'&&(!photos.length||photos.reduce((s,f)=>s+f.size,0)>32000000))throw Error('Select photos totaling up to 32 MB.')
  const result=await PDFDocument.create()
  const count=job==='photos'?photos.length:doc.numPages
  const redact=edits.some(a=>a.type==='redact')
  const source=editing()&&!redact?await PDFDocument.load(await doc.getData()):null
  let total=0
  for(let i=1;i<=count;i++){
    status('Preparing page '+i+' of '+count)
    if(source&&!edits.some(a=>a.page===i)){
      const [copy]=await result.copyPages(source,[i-1])
      result.addPage(copy)
      continue
    }
    let c,w,h
    const [limit,q]=({high:[2100,.88],medium:[1500,.72],low:[1000,.52]})[$('quality').value]||[2000,.9]
    if(job==='photos'){
      c=await bitmap(photos[i-1])
      const scale=842/Math.max(c.width,c.height)
      w=c.width*scale;h=c.height*scale
    }else{
      const {output,natural}=await render(i,job==='compress'?limit:2200)
      c=output;w=natural.width;h=natural.height
      if(editing())paint(c,i)
    }
    const png=editing()||job==='photos'&&photos[i-1].type==='image/png'
    const image=await blob(c,png?'image/png':'image/jpeg',q)
    total+=image.size
    if(total>35000000)throw Error('Copy too large. Try fewer pages or stronger compression.')
    const bytes=await image.arrayBuffer()
    const embedded=png?await result.embedPng(bytes):await result.embedJpg(bytes)
    await embedded.embed()
    result.addPage([w,h]).drawImage(embedded,{x:0,y:0,width:w,height:h})
    c.width=0
  }
  return result.save()
}
$('run').onclick=async()=>{
  if(running)return
  running=true
  $('studio').inert=true
  $('close').disabled=true
  status('Preparing copy…')
  try{
    const out=await build()
    if(out.length>36000000)throw Error('Output exceeds 36 MB. Try a smaller file.')
    if(job==='compress'){
      const input=(await doc.getData()).length
      if(out.length>=input)throw Error('The original is already smaller. Try another setting.')
      status(size(input)+' → '+size(out.length)+' · '+Math.round(100*(1-out.length/input))+'% smaller')
    }
    const url=await new Promise((resolve,reject)=>{
      const reader=new FileReader()
      reader.onload=()=>resolve(reader.result)
      reader.onerror=()=>reject(Error('Encoding failed.'))
      reader.readAsDataURL(new Blob([out]))
    })
    const ext=job==='export'?($('format').value==='png'?'png':'jpg'):'pdf'
    if(!window.Studio.write(url.split(',')[1],ext))throw Error('Save unavailable. Try again.')
    if(job!=='compress')status('Choose where to save the new copy.')
    $('password').value=$('confirm').value=''
  }catch(e){status(e.message||'Could not create copy.')}
  finally{
    running=false
    $('studio').inert=false
    $('close').disabled=false
    $('progress').scrollIntoView({block:'nearest'})
  }
}
