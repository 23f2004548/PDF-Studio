import * as scanner from './scan.js'
import * as studio from './studio.js'
import * as pdf from './pdf.js'
import { organize, subset } from '../ui/src/organize.ts'
pdf.GlobalWorkerOptions.workerSrc='./worker.js'
const $=s=>document.querySelector(s)
const on=(id,fn)=>$('#'+id).onclick=fn
const modal=$('dialog'), area=$('main')
let action="", doc, page=1, zoom=1, searchId=0, timer, data, key, busy=false
function tell(text){
  clearTimeout(timer)
  $('#msg').textContent=text
  timer=setTimeout(()=>$('#msg').textContent='',3500)
}
const stack=$('#stack')
let continuous=localStorage.getItem('layout')!=='single'
let heights=[],offsets=[],width=0, viewWidth=0, active=new Map(), pendingFrame=0
let gesture, stroke, tool='highlight', ink='#ffde36', redo=new Map()
const clamp=(n,min,max)=>Math.min(max,Math.max(min,n))
function current(n){
  page=n
  if(document.activeElement!==$('#page'))$('#page').value=n
  $('#prev').disabled=n===1
  $('#next').disabled=n===doc.numPages
  try{localStorage.setItem('position-'+key,n)}catch{}
  historyButtons()
}
function discard(item){
  item.task?.cancel()
  item.node.remove()
  item.paper.width=item.layer.width=0
}
function clearView(){
  for(const item of active.values())discard(item)
  active.clear()
  heights=[]
  offsets=[]
  gesture=stroke=null
  redo.clear()
  cancelAnimationFrame(pendingFrame)
  pendingFrame=0
}
function height(n){return width*(heights[n]||1.414)}
function layout(){
  viewWidth=area.clientWidth
  width=Math.max(1,Math.round(viewWidth*zoom))
  let y=0
  if(continuous){
    for(let n=1;n<=doc.numPages;n++){
      offsets[n]=y
      y+=height(n)+10
    }
    // Allow the last page to align with the top of the viewport.
    y+=Math.max(0,area.clientHeight-height(doc.numPages)-10)
  }else{
    offsets[page]=Math.max(0,(area.clientHeight-height(page))/2)
    y=Math.max(area.clientHeight,height(page))
  }
  stack.style.width=width+'px'
  stack.style.height=Math.ceil(y)+'px'
  for(const [n,item] of active)place(n,item)
  $('#fit').textContent=zoom===1?'Fit':Math.round(zoom*100)+'%'
  $('#flow').textContent=continuous?'Continuous':'Single page'
  $('#flow').setAttribute('aria-pressed',String(continuous))
}
function place(n,item){
  item.node.style.top=offsets[n]+'px'
  item.node.style.height=height(n)+'px'
}
function at(y){
  if(!continuous)return page
  let a=1,b=doc.numPages
  while(a<b){
    const mid=Math.ceil((a+b)/2)
    if(offsets[mid]<=y)a=mid
    else b=mid-1
  }
  return a
}
function schedule(){
  if(!pendingFrame)pendingFrame=requestAnimationFrame(()=>{
    pendingFrame=0
    if(!doc||gesture?.span||stroke)return
    const n=at(area.scrollTop+Math.min(area.clientHeight*.3,height(page)*.45))
    if(n!==page)current(n)
    update()
  })
}
area.addEventListener('scroll',schedule)
function update(){
  const start=continuous?Math.max(1,at(area.scrollTop)-1):page
  const end=continuous?Math.min(doc.numPages,at(area.scrollTop+area.clientHeight)+1):page
  for(const [n,item] of active){
    if(n<start||n>end){
      active.delete(n)
      discard(item)
    }
  }
  const order=[page]
  for(let n=start;n<=end;n++)if(n!==page)order.push(n)
  for(const n of order){
    let item=active.get(n)
    if(!item){
      const node=document.createElement('div')
      node.className='sheet'
      node.dataset.page=n
      node.setAttribute('aria-label','Page '+n)
      const paper=document.createElement('canvas'),layer=document.createElement('canvas')
      layer.className='ink'
      node.append(paper,layer)
      stack.append(node)
      item={node,paper,layer}
      active.set(n,item)
      place(n,item)
    }
    if(item.target!==width)render(n,item)
  }
}
async function render(n,item){
  item.task?.cancel()
  const token=item.token=Symbol()
  item.target=width
  const live=()=>active.get(n)===item&&item.token===token
  try{
    const p=await doc.getPage(n)
    if(!live())return
    const base=p.getViewport({scale:1})
    if(!heights[n]){
      const top=at(area.scrollTop), delta=area.scrollTop-offsets[top]
      heights[n]=base.height/base.width
      layout()
      if(continuous)area.scrollTop=offsets[top]+delta
      schedule()
    }
    const scale=Math.min(width*devicePixelRatio/base.width,Math.sqrt(2600000/(base.width*base.height)),4096/Math.max(base.width,base.height))
    const viewport=p.getViewport({scale})
    const temp=document.createElement('canvas')
    temp.width=viewport.width
    temp.height=viewport.height
    item.task=p.render({canvas:temp,viewport})
    await item.task.promise
    if(!live())return
    item.task=null
    item.paper.replaceWith(temp)
    item.paper.width=0
    item.paper=temp
    item.layer.width=temp.width
    item.layer.height=temp.height
    item.ready=true
    paint(n)
    p.cleanup()
  }catch(error){
    if(live()&&error.name!=='RenderingCancelledException')tell('Could not display page '+n+'.')
  }
}
function show(n=page){
  if(!doc)return
  const target=clamp(Math.trunc(n)||1,1,doc.numPages)
  if(page!==target)marking(false)
  current(target)
  layout()
  area.scrollTo(0,continuous?offsets[target]:0)
  update()
}
on('flow',()=>{
  continuous=!continuous
  localStorage.setItem('layout',continuous?'continuous':'single')
  modal.close()
  show()
})
function anchor(x,y){
  const n=at(area.scrollTop+y)
  return {n,x:(area.scrollLeft+x-Math.max(0,(viewWidth-width)/2))/width,y:(area.scrollTop+y-offsets[n])/height(n)}
}
function magnify(value,focus,x,y,preview=false){
  zoom=clamp(value,.5,4)
  layout()
  area.scrollTo(focus.x*width+Math.max(0,(viewWidth-width)/2)-x,offsets[focus.n]+focus.y*height(focus.n)-y)
  if(!preview)update()
}
function centerZoom(value){
  if(!doc)return
  const x=area.clientWidth/2,y=area.clientHeight/2
  magnify(value,anchor(x,y),x,y)
}
$('#open').onchange=async e=>{
  const file=e.target.files[0]
  e.target.value=''
  await load(file)
}
async function load(file){
  if(!file||busy)return
  busy=true
  tell('Opening document…')
  try{
    if(file.size>32000000)throw Error('Choose a PDF under 32 MB.')
    const bytes=new Uint8Array(await file.arrayBuffer())
    const hash=await crypto.subtle.digest('SHA-256',bytes)
    const task=pdf.getDocument({data:bytes,cMapUrl:new URL('./cmaps/',location.href).href,cMapPacked:true,
      standardFontDataUrl:new URL('./standard_fonts/',location.href).href,wasmUrl:new URL('./wasm/',location.href).href})
    let cancelPassword
    task.onPassword=(submit,reason)=>{
      panel('unlock',reason===2?'Incorrect password':'Protected PDF')
      $('#openPass').value=''
      $('#openPass').focus()
      cancelPassword=()=>task.destroy()
      modal.addEventListener('close',cancelPassword,{once:true})
      $('#readLocked').onclick=()=>{
        const pass=$('#openPass').value
        $('#openPass').value=''
        modal.removeEventListener('close',cancelPassword)
        modal.close()
        submit(pass)
      }
    }
    const next=await task.promise
    clearView()
    doc?.destroy()
    doc=next
    sourceSize=file.size
    key='studio-'+Array.from(new Uint8Array(hash)).join('-')
    data=JSON.parse(localStorage.getItem(key)||'{"marks":[],"notes":{}}')
    $('#title').textContent=file.name
    reading(true)
    refresh()
    $('#home').hidden=true
    for(const el of [area,$('nav'),$('footer')])el.hidden=false
    $('#count').textContent='/ '+doc.numPages
    $('#query').value=''
    $('#watermark').value=''
    $('#numbers').checked=$('#highlights').checked=false
    $('#even').disabled=doc.numPages<2
    $('#extras').value=''
    $('#files').textContent=''
    $('#organize select').value='0'
    $('#range').value='1-'+doc.numPages
    zoom=1
    tell('')
    await show(Number(localStorage.getItem('position-'+key))||1)
    if(action==='scanPdf')scanner.open(panel,doc)
    else if(action.startsWith('job-'))studio.start(action.slice(4),doc,page,sourceSize,panel)
    else if(action && doc){
      if(action==='rotate')$('#organize select').value='90'
      if(action==='extract')$('#range').value=page
      panel('organize',{merge:'Merge PDFs',extract:'Extract pages',rotate:'Rotate pages',
        stamp:'Add watermark',paginate:'Number pages',parity:'Odd or even pages'}[action])
      if(action==='paginate')$('#numbers').checked=true
      if(action==='parity')$('#odd').click()
      if(action==='stamp'||action==='paginate'){
        const field=action==='stamp'?$('#watermark'):$('#numbers')
        field.scrollIntoView({block:'center'})
        field.focus({preventScroll:true})
      }
    }
    action=''
  }catch(err){tell(err.message.startsWith('Choose')?err.message:'Cannot open PDF. Check the file and use an unencrypted copy.')}
  finally{busy=false}
}
on('prev',()=>show(page-1))
on('next',()=>show(page+1))
$('#page').onchange=e=>{e.target.blur();show(+e.target.value)}
for(const [id,delta] of [['minus',-.25],['plus',.25],['fit',0]])
  on(id,()=>{centerZoom(delta?zoom+delta:1)})
new ResizeObserver(()=>{
  if(doc&&offsets.length&&area.clientWidth)centerZoom(zoom)
}).observe(area)
function panel(id,title){
  document.querySelectorAll('section').forEach(s=>s.hidden=s.id!==id)
  $('h2').textContent=title
  $('#results').replaceChildren()
  $('#error').textContent=''
  if(id==='organize'){
    $('#savedPages').disabled=!data.marks.length
    $('#highlights').disabled=!Object.values(data.highlights||{}).some(list=>list.length)
  }
  modal.showModal()
  modal.scrollTop=0
}
on('close',()=>modal.close())
modal.onclose=()=>searchId++
window.back=()=>{
  if(studio.locked()||scanner.locked())return true
  if(modal.open){modal.close();return true}
  if(!doc)return false
  if(!$('#palette').hidden){marking(false);return true}
  reading(false)
  clearView()
  doc.destroy()
  doc=null
  for(const el of [area,$('nav'),$('footer')])el.hidden=true
  $('#home').hidden=false
  $('#title').textContent='PDF Studio'
  return true
}
function persist(){
  try{localStorage.setItem(key,JSON.stringify(data))}
  catch{tell('Device storage full. Changes could not be saved.')}
}
function result(n,text){
  const b=document.createElement('button')
  b.textContent='Page '+n+' · '+text
  b.onclick=()=>{modal.close();show(n)}
  $('#results').append(b)
}
on('notes',()=>{
  panel('note','Notes · page '+page)
  $('textarea').value=data.notes[page]||''
  for(const [n,text] of Object.entries(data.notes))if(+n!==page&&text)result(+n,text.slice(0,72))
})
$('textarea').oninput=e=>{data.notes[page]=e.target.value;persist()}
function marks(){
  $('#results').replaceChildren()
  $('#toggle').textContent=(data.marks.includes(page)?'Remove bookmark · ':'Bookmark page ')+page
  for(const n of data.marks)result(n,data.notes[n]?.slice(0,60)||'Go to page')
}
on('marks',()=>{panel('bookmark','Bookmarks');marks()})
on('toggle',()=>{
  data.marks=data.marks.includes(page)?data.marks.filter(n=>n!==page):[...data.marks,page].sort((a,b)=>a-b)
  marks();persist()
})
on('find',()=>panel('search','Search'))
$('form').onsubmit=async e=>{
  e.preventDefault()
  const id=++searchId, q=$('#query').value.trim().toLowerCase()
  const list=$('#results')
  list.replaceChildren()
  if(!q)return
  const status=document.createElement('p')
  list.append(status)
  let hits=0
  try{
    for(let i=1;i<=doc.numPages;i++){
      status.textContent='Searching page '+i
      const p=await doc.getPage(i)
      const text=(await p.getTextContent()).items.map(t=>t.str).join(' ')
      if(id!==searchId)return
      const pos=text.toLowerCase().indexOf(q)
      if(pos>=0){hits++;result(i,text.slice(Math.max(0,pos-25),pos+60))}
    }
    status.textContent=hits?hits+' matching pages':'No matching text. Scans may need OCR.'
  }catch{status.textContent='Search interrupted.'}
}
on('tools',()=>panel('organize','Organize pages'))
on('odd',()=>$('#range').value=subset(doc.numPages,true))
on('even',()=>$('#range').value=subset(doc.numPages,false))
on('savedPages',()=>$('#range').value=data.marks.join(', '))
on('current',()=>$('#range').value=page)
on('all',()=>$('#range').value='1-'+doc.numPages)
on('reverse',()=>$('#range').value=doc.numPages+'-1')
$('#extras').onchange=e=>$('#files').textContent=Array.from(e.target.files,f=>f.name).join(' • ')
on('save',async()=>{
  if(busy)return
  busy=true
  $('#save').disabled=true
  $('#error').textContent='Preparing PDF…'
  try{
    const extra=Array.from($('#extras').files)
    const bytes=await doc.getData()
    if(extra.reduce((size,f)=>size+f.size,bytes.length)>32000000)throw Error('Use less than 32 MB in total.')
    const out=await organize(bytes,$('#range').value,+$('#organize select').value,extra,{
      numbers:$('#numbers').checked, watermark:$('#watermark').value,
      highlights:$('#highlights').checked ? data.highlights : undefined
    })
    if(out.length>36000000)throw Error('Export too large. Select fewer pages.')
    const reader=new FileReader()
    const url=await new Promise((resolve,reject)=>{
      reader.onload=()=>resolve(reader.result)
      reader.onerror=()=>reject(Error('Export failed.'))
      reader.readAsDataURL(new Blob([out],{type:'application/pdf'}))
    })
    if(!window.Studio.save(url.split(',')[1]))throw Error('Save unavailable.')
    modal.close()
  }catch(e){$('#error').textContent=e.message;$('#error').scrollIntoView({block:'nearest'})}
  finally{busy=false;$('#save').disabled=false}
})

const icons={
  marker:'M3 21h9M5 16l4 3 12-12-4-4L5 15zM13 7l4 4M6 17l-2 2',
  exit:'M20 12H4m7-7-7 7 7 7',
  prev:'M15 6l-6 6 6 6',next:'M9 6l6 6-6 6',
  pin:'M8 3h8l-1 7 4 4v1H5v-1l4-4zM12 15v7',
  choose:'M2 7V5a2 2 0 0 1 2-2h5l3 3h8a2 2 0 0 1 2 2v2M2 7v12a1 1 0 0 0 1 1h16l3-10H5L3 20',
  stamp:'M4 20h16M3 17v-3h18v3zM9 14l1-5a4 4 0 1 1 4 0l1 5',
  paginate:'M10 3 6 21M18 3l-4 18M4 9h17M3 15h17',
  parity:'M3 4h7v16H3zM14 4h7v16h-7zM6 9h1v6M16 10q2-3 3 0l-3 5h3',
  merge:'M8 7h12v14H8zM4 16H3V3h12v1M11 14h6m-3-3v6',
  extract:'M10 4H4v16h12v-5M13 3h8v8M21 3 10 14',
  rotate:'M3 10a9 9 0 1 1 2 8M3 4v6h6M10 9h5v7h-5z',
  list:'M3 3h7v8H3zM14 3h7v8h-7zM3 15h7v6H3zM14 15h7v6h-7z',
  find:'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0M16 16l5 5',
  marks:'M6 3h12v18l-6-4-6 4z',
  notes:'M14 4H4v16h16v-9M9 15l1-4 9-9 3 3-9 9z',
  tools:'M3 6h8m4 0h6M3 18h3m5 0h10M3 12h13m4 0h1M11 4h4v4h-4zM6 16h5v4H6zM16 10h4v4h-4z'
}
for(const [id,d] of Object.entries(icons))
  $('#'+id).insertAdjacentHTML('afterbegin','<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+d+'"/></svg>')

function reading(enabled){
  marking(false)
  document.body.classList.toggle('reading',enabled)
  for(const id of ['marker','pin','exit','browse'])$('#'+id).hidden=!enabled
  $('#brand').hidden=enabled
}
on('exit',()=>window.back())
for(const mode of ['merge','extract','rotate','stamp','paginate','parity'])on(mode,()=>{
  action=mode
  $('#open').click()
})
for(const id of ['browse','choose'])$('#'+id).addEventListener('click',e=>{
  if(e.target!==$('#open'))action=''
})

let batch=0,previewId=0
async function thumbnails(start){
  const id=++previewId,source=doc
  batch=start
  const end=Math.min(start+9,source.numPages)
  $('#span').textContent=(start+1)+'–'+end
  $('#before').disabled=!start
  $('#after').disabled=end===source.numPages
  const grid=$('#thumbs')
  grid.replaceChildren()
  for(let n=start+1;n<=end;n++){
    const button=document.createElement('button'), thumb=document.createElement('canvas')
    button.append(thumb,String(n))
    if(n===page)button.className='active'
    button.onclick=()=>{modal.close();show(n)}
    grid.append(button)
    try{
      const p=await source.getPage(n)
      if(id!==previewId)return
      const base=p.getViewport({scale:1})
      const viewport=p.getViewport({scale:260/Math.max(base.width,base.height)})
      thumb.width=viewport.width
      thumb.height=viewport.height
      await p.render({canvas:thumb,viewport}).promise
    }catch{thumb.hidden=true}
    if(id!==previewId)return
  }
}
on('list',()=>{panel('pages','Document pages');thumbnails(Math.floor((page-1)/9)*9)})
on('before',()=>thumbnails(batch-9))
on('after',()=>thumbnails(batch+9))
modal.addEventListener('close',()=>previewId++)

const library=new Promise((resolve,reject)=>{
  const request=indexedDB.open('studio-files',1)
  request.onupgradeneeded=()=>request.result.createObjectStore('files')
  request.onsuccess=()=>resolve(request.result)
  request.onerror=()=>reject(request.error)
})
async function files(method,...args){
  const db=await library
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('files',method==='getAllKeys'||method==='get'?'readonly':'readwrite')
    const request=tx.objectStore('files')[method](...args)
    tx.oncomplete=()=>resolve(request.result)
    tx.onabort=()=>reject(tx.error)
  })
}
async function refresh(){
  try{
    const keys=await files('getAllKeys')
    $('#pin').classList.toggle('active',keys.includes(key))
    $('#pin').setAttribute('aria-pressed',String(keys.includes(key)))
    const list=$('#library')
    list.replaceChildren()
    for(const id of keys){
      const row=document.createElement('div'), open=document.createElement('button'), remove=document.createElement('button')
      row.className='row'
      open.textContent=localStorage.getItem('name-'+id)||'Saved PDF'
      open.onclick=async()=>{
        action=''
        try{await load(await files('get',id))}catch{tell('Unable to reopen this copy.')}
      }
      remove.textContent='×'
      remove.setAttribute('aria-label','Remove pinned copy')
      remove.onclick=()=>unpin(id)
      row.append(open,remove)
      list.append(row)
    }
  }catch{tell('Pinned files unavailable.')}
}
async function unpin(id){
  try{
    await files('delete',id)
    localStorage.removeItem('name-'+id)
    await refresh()
    tell('Pinned copy removed. Original unchanged.')
  }catch{tell('Could not remove copy.')}
}
on('pin',async()=>{
  if(!doc||busy)return
  const id=key,name=$('#title').textContent
  if($('#pin').classList.contains('active'))return unpin(id)
  try{
    const copy=new File([await doc.getData()],name,{type:'application/pdf'})
    await files('put',copy,id)
    localStorage.setItem('name-'+id,name)
    await refresh()
    tell('Copy pinned on this device.')
  }catch{tell('Could not save a copy. Check device storage.')}
})
refresh()

const distance=([a,b])=>Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY)
function midpoint([a,b]){
  const r=area.getBoundingClientRect()
  return [(a.clientX+b.clientX)/2-r.left,(a.clientY+b.clientY)/2-r.top]
}
area.addEventListener('touchstart',e=>{
  if(!$('#palette').hidden)return
  const first=e.touches[0]
  gesture={x:first.clientX,y:first.clientY,zoom}
  if(e.touches.length===2){
    gesture.span=distance(e.touches)
    gesture.focus=anchor(...midpoint(e.touches))
  }
},{passive:true})
area.addEventListener('touchmove',e=>{
  if(!gesture?.span||e.touches.length!==2)return
  e.preventDefault()
  magnify(gesture.zoom*distance(e.touches)/gesture.span,gesture.focus,...midpoint(e.touches),true)
},{passive:false})
area.addEventListener('touchend',e=>{
  if(!gesture)return
  const {x,y,span}=gesture
  gesture=null
  if(span){schedule();return}
  const dx=e.changedTouches[0].clientX-x,dy=e.changedTouches[0].clientY-y
  if(!continuous&&zoom<=1&&Math.abs(dx)>55&&Math.abs(dx)>Math.abs(dy)*2)show(page+(dx<0?1:-1))
})
area.ontouchcancel=()=>{gesture=null;schedule()}
area.ondblclick=e=>{
  if(!$('#palette').hidden)return
  const r=area.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top
  magnify(zoom>1?1:2,anchor(x,y),x,y)
}
function marking(enabled){
  const n=stroke?.page
  stroke=null
  if(n)paint(n)
  $('#palette').hidden=!enabled
  document.body.classList.toggle('marking',enabled)
  $('#marker').setAttribute('aria-pressed',String(enabled))
  if(doc&&width&&offsets.length){layout();schedule()}
}
function paint(n){
  const layer=active.get(n)?.layer
  if(!layer)return
  const ctx=layer.getContext('2d'),w=layer.width,h=layer.height
  ctx.clearRect(0,0,w,h)
  ctx.lineCap=ctx.lineJoin='round'
  for(const mark of [...(data.highlights?.[n]||[]),stroke?.page===n?stroke.mark:null]){
    if(!mark)continue
    if(mark.points){
      ctx.globalAlpha=1
      ctx.strokeStyle=mark.ink
      ctx.lineWidth=mark.size*w
      ctx.beginPath()
      mark.points.forEach(([x,y],i)=>i?ctx.lineTo(x*w,y*h):ctx.moveTo(x*w,y*h))
      ctx.stroke()
    }else{
      ctx.globalAlpha=.55
      ctx.fillStyle=mark.ink
      ctx.fillRect(mark.x*w,mark.y*h,mark.w*w,mark.h*h)
    }
  }
}
function historyButtons(){
  $('#undo').disabled=!data?.highlights?.[page]?.length
  $('#redo').disabled=!redo.get(page)?.length
}
function color(value){
  ink=value
  for(const b of document.querySelectorAll('[data-ink]'))b.setAttribute('aria-pressed',String(b.dataset.ink===ink))
}
for(const b of document.querySelectorAll('[data-ink]')){
  b.style.setProperty('--ink',b.dataset.ink)
  b.onclick=()=>color(b.dataset.ink)
}
for(const b of document.querySelectorAll('[data-tool]')){
  b.onclick=()=>{
    tool=b.dataset.tool
    for(const t of document.querySelectorAll('[data-tool]'))t.setAttribute('aria-pressed',String(t===b))
    color(tool==='highlight'?'#ffde36':'#245ad6')
  }
}
$('[data-tool]').click()
on('marker',()=>marking($('#palette').hidden))
on('finish',()=>marking(false))
on('undo',()=>{
  const mark=data.highlights?.[page]?.pop()
  if(!mark)return
  if(!redo.has(page))redo.set(page,[])
  redo.get(page).push(mark)
  persist();paint(page);historyButtons()
})
on('redo',()=>{
  const mark=redo.get(page)?.pop()
  if(!mark)return
  data.highlights[page].push(mark)
  persist();paint(page);historyButtons()
})
function point(e){
  const rect=stroke.layer.getBoundingClientRect()
  return [clamp((e.clientX-rect.left)/rect.width,0,1),clamp((e.clientY-rect.top)/rect.height,0,1)]
}
area.onpointerdown=e=>{
  if($('#palette').hidden||!e.isPrimary||!e.target.matches('.ink'))return
  const n=Number(e.target.parentNode.dataset.page)
  if(!active.get(n)?.ready)return
  current(n)
  e.target.setPointerCapture(e.pointerId)
  stroke={page:n,layer:e.target,id:e.pointerId}
  const [x,y]=point(e)
  stroke.mark=tool==='highlight'?{x,y,ink,w:0,h:0}:{ink,size:tool==='pen'?.005:.003,points:[[x,y]]}
}
function extend(e){
  const m=stroke.mark,[x,y]=point(e)
  if(m.points){
    if(tool==='underline')m.points[1]=[x,m.points[0][1]]
    else{
      const last=m.points[m.points.length-1]
      if(Math.hypot(last[0]-x,last[1]-y)>.0008)m.points.push([x,y])
    }
  }else{
    m.w=x-m.x
    m.h=Math.abs(y-m.y)<.018?.018:y-m.y
  }
}
area.onpointermove=e=>{
  if(stroke?.id!==e.pointerId)return
  extend(e)
  paint(stroke.page)
}
area.onpointerup=e=>{
  if(stroke?.id!==e.pointerId)return
  extend(e)
  const {page:n,mark}=stroke
  stroke=null
  if(mark.points?mark.points.length>1:Math.abs(mark.w)>.01){
    data.highlights??={}
    data.highlights[n]??=[]
    data.highlights[n].push(mark)
    redo.delete(n)
    persist()
  }
  paint(n)
  historyButtons()
}
area.onpointercancel=()=>{if(stroke){const n=stroke.page;stroke=null;paint(n)}}


let sourceSize=0
studio.connect((mode,home)=>{
  if(mode==='photos')studio.start(mode,null,1,0,panel)
  else if(home){
    action='job-'+mode
    $('#open').click()
  }else studio.start(mode,doc,page,sourceSize,panel)
})

on('newScan',()=>scanner.open(panel))
on('newOcr',()=>{
  action='scanPdf'
  $('#open').click()
})
on('readOcr',()=>scanner.open(panel,doc))
