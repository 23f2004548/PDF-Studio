import * as pdf from './pdf.js'
import { organize } from '../ui/src/organize.ts'
pdf.GlobalWorkerOptions.workerSrc='./worker.js'
const $=s=>document.querySelector(s)
const on=(id,fn)=>$('#'+id).onclick=fn
const modal=$('dialog'), canvas=$('canvas'), area=$('main')
let doc, page=1, zoom=1, renderId=0, searchId=0, timer, data, key, busy=false
function tell(text){
  clearTimeout(timer)
  $('#msg').textContent=text
  timer=setTimeout(()=>$('#msg').textContent='',3500)
}
async function show(n=page){
  if(!doc)return
  page=Math.min(doc.numPages,Math.max(1,Math.trunc(n)||1))
  $('#page').value=page
  const id=++renderId
  try{
    const p=await doc.getPage(page)
    if(id!==renderId)return
    const width=area.clientWidth*zoom
    const base=p.getViewport({scale:1})
    const scale=Math.min(width*devicePixelRatio/base.width, Math.sqrt(6000000/(base.width*base.height)),4096/Math.max(base.width,base.height))
    const viewport=p.getViewport({scale})
    const temp=document.createElement('canvas')
    temp.width=viewport.width
    temp.height=viewport.height
    await p.render({canvas:temp,viewport}).promise
    if(id!==renderId)return
    canvas.width=temp.width
    canvas.height=temp.height
    canvas.style.width=width+'px'
    canvas.getContext('2d').drawImage(temp,0,0)
    area.scrollTo(0,0)
    p.cleanup()
  }catch{if(id===renderId)tell('Could not display this page.')}
}
$('#open').onchange=async e=>{
  const file=e.target.files[0]
  e.target.value=''
  if(!file||busy)return
  busy=true
  tell('Opening document…')
  try{
    if(file.size>32000000)throw Error('Choose a PDF under 32 MB.')
    const bytes=new Uint8Array(await file.arrayBuffer())
    const hash=await crypto.subtle.digest('SHA-256',bytes)
    const next=await pdf.getDocument({data:bytes,cMapUrl:new URL('./cmaps/',location.href).href,cMapPacked:true,
      standardFontDataUrl:new URL('./standard_fonts/',location.href).href,wasmUrl:new URL('./wasm/',location.href).href}).promise
    doc?.destroy()
    doc=next
    key='studio-'+Array.from(new Uint8Array(hash)).join('-')
    data=JSON.parse(localStorage.getItem(key)||'{"marks":[],"notes":{}}')
    $('#title').textContent=file.name
    $('#home').hidden=true
    for(const el of [area,$('nav'),$('footer')])el.hidden=false
    $('#count').textContent='/ '+doc.numPages
    $('#query').value=''
    $('#extras').value=''
    $('#files').textContent=''
    $('select').value='0'
    $('#range').value='1-'+doc.numPages
    zoom=1
    tell('')
    await show(1)
  }catch(err){tell(err.message.startsWith('Choose')?err.message:'Cannot open PDF. Check the file and use an unencrypted copy.')}
  finally{busy=false}
}
on('prev',()=>show(page-1))
on('next',()=>show(page+1))
$('#page').onchange=e=>show(+e.target.value)
for(const [id,delta] of [['minus',-.25],['plus',.25],['fit',0]])
  on(id,()=>{zoom=delta?Math.min(4,Math.max(.5,zoom+delta)):1;show()})
window.onresize=()=>{if(!modal.open)show()}
function panel(id,title){
  document.querySelectorAll('section').forEach(s=>s.hidden=s.id!==id)
  $('h2').textContent=title
  $('#results').replaceChildren()
  $('#error').textContent=''
  modal.showModal()
}
on('close',()=>modal.close())
modal.onclose=()=>searchId++
window.back=()=>{
  if(modal.open){modal.close();return true}
  if(!doc)return false
  renderId++
  doc.destroy()
  doc=null
  canvas.width=0
  for(const el of [area,$('nav'),$('footer')])el.hidden=true
  $('#home').hidden=false
  $('#title').textContent='PDF Studio'
  return true
}
function persist(){
  try{localStorage.setItem(key,JSON.stringify(data))}
  catch{$('#error').textContent='Device storage full. Changes could not be saved.'}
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
    const out=await organize(bytes,$('#range').value,+$('select').value,extra)
    if(out.length>36000000)throw Error('Export too large. Select fewer pages.')
    const reader=new FileReader()
    const url=await new Promise((resolve,reject)=>{
      reader.onload=()=>resolve(reader.result)
      reader.onerror=()=>reject(Error('Export failed.'))
      reader.readAsDataURL(new Blob([out],{type:'application/pdf'}))
    })
    if(!window.Studio.save(url.split(',')[1]))throw Error('Save unavailable.')
    modal.close()
  }catch(e){$('#error').textContent=e.message}
  finally{busy=false;$('#save').disabled=false}
})
