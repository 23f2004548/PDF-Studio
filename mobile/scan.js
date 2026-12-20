import { PDFDocument, StandardFonts } from '../ui/node_modules/pdf-lib/es/index.js'
import { pageOrder } from '../ui/src/organize.ts'

const $=id=>document.getElementById(id)
const dialog=document.querySelector('dialog'), preview=$('sheetPreview')
const sizeLimit=32000000
let pages=[],index=0,source=null,version=0,running=false,cancelled=false,output=null,drag,worker,abort
const status=text=>{$('scanStatus').textContent=text}
export const locked=()=>running
const surface=(w,h)=>Object.assign(document.createElement('canvas'),{width:Math.max(1,Math.round(w)),height:Math.max(1,Math.round(h))})
const encode=c=>new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(Error('Could not encode image.')),'image/jpeg',.88))
function invalidate(){
  output=null
  $('words').value=''
  $('transcript').hidden=true
  $('scanRun').textContent=source||$('useOcr').checked?'Create searchable PDF':'Create image PDF'
  status('')
}
function reset(){
  version++
  pages=[];index=0;source=null;drag=null;preview.width=0
  invalidate()
}
dialog.addEventListener('close',()=>{if(!dialog.open&&!running)reset()})
dialog.addEventListener('cancel',e=>{if(running)e.preventDefault()})
export function open(panel,doc=null){
  reset()
  source=doc
  panel('scanner',doc?'Searchable PDF':'Document scanner')
  $('acquire').hidden=!!doc
  $('ocrRange').hidden=!doc
  $('scanRange').value=doc?'1-'+doc.numPages:''
  $('review').hidden=true
  $('useOcr').checked=true
  $('scanRun').disabled=!source
  invalidate()
}
$('scanRange').oninput=invalidate
$('useOcr').onchange=invalidate

// Hold compressed blobs between renders, never full-size camera bitmaps.
async function photo(item,max){
  const img=await createImageBitmap(item.file)
  const ratio=Math.min(1,max/Math.max(img.width,img.height))
  const w=img.width*ratio,h=img.height*ratio,swap=item.turn%2
  const W=swap?h:w,H=swap?w:h
  const [x,y,rw,rh]=item.crop
  const c=surface(W*rw,H*rh),ctx=c.getContext('2d')
  ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height)
  ctx.translate(W*(.5-x),H*(.5-y))
  ctx.rotate(item.turn*Math.PI/2)
  ctx.drawImage(img,-w/2,-h/2,w,h)
  img.close()
  if(item.look!=='color'){
    const pixels=ctx.getImageData(0,0,c.width,c.height),a=pixels.data
    for(let i=0;i<a.length;i+=4){
      const v=.299*a[i]+.587*a[i+1]+.114*a[i+2]
      a[i]=a[i+1]=a[i+2]=item.look==='paper'?(v<155?0:255):v
    }
    ctx.putImageData(pixels,0,0)
  }
  return c
}
async function review(){
  const id=++version,item=pages[index]
  invalidate()
  $('scanRun').disabled=!item
  $('review').hidden=!item
  if(!item)return
  $('scanPage').textContent=(index+1)+' / '+pages.length
  $('scanPrev').disabled=index===0
  $('scanNext').disabled=index===pages.length-1
  $('look').value=item.look
  preview.width=0
  try{
    const c=await photo(item,900)
    if(id!==version)return
    preview.width=c.width;preview.height=c.height
    preview.getContext('2d').drawImage(c,0,0)
  }catch{if(id===version)status('Cannot read this image. Remove it and choose a JPG or PNG.')}
}
for(const id of ['shot','gallery'])$(id).onchange=async e=>{
  const files=Array.from(e.target.files),session=version
  e.target.value=''
  if(!files.length)return
  try{
    if([...pages.map(p=>p.file),...files].reduce((a,f)=>a+f.size,0)>sizeLimit)throw Error('Choose up to 32 MB of images per scan.')
    const items=[]
    for(const image of files){
      const file=id==='shot'?new Blob([await image.arrayBuffer()],{type:'image/jpeg'}):image
      if(!file.size)throw Error('Empty photo. Try again.')
      items.push({file,turn:0,crop:[0,0,1,1],look:'color'})
    }
    if(session!==version||running)return
    index=pages.length
    pages.push(...items)
    review()
  }catch(err){status(err.message)}
  finally{if(id==='shot')window.Studio?.clearShot?.()}
}
$('scanPrev').onclick=()=>{index--;review()}
$('scanNext').onclick=()=>{index++;review()}
$('discard').onclick=()=>{pages.splice(index,1);index=Math.max(0,Math.min(index,pages.length-1));review()}
$('restore').onclick=()=>{pages[index].crop=[0,0,1,1];review()}
$('turn').onclick=()=>{
  const item=pages[index],[x,y,w,h]=item.crop
  item.turn=(item.turn+1)%4
  item.crop=[1-y-h,x,h,w]
  review()
}
$('look').onchange=e=>{pages[index].look=e.target.value;review()}
function relative(e){
  const r=preview.getBoundingClientRect()
  return [(e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height].map(v=>Math.min(1,Math.max(0,v)))
}
preview.onpointerdown=e=>{
  if(!e.isPrimary)return
  preview.setPointerCapture(e.pointerId)
  const ctx=preview.getContext('2d')
  drag={start:relative(e),pixels:ctx.getImageData(0,0,preview.width,preview.height)}
}
preview.onpointermove=e=>{
  if(!drag||!e.isPrimary)return
  const [x,y]=drag.start,[u,v]=relative(e),ctx=preview.getContext('2d')
  ctx.putImageData(drag.pixels,0,0)
  ctx.strokeStyle='#307cea';ctx.lineWidth=5
  ctx.strokeRect(x*preview.width,y*preview.height,(u-x)*preview.width,(v-y)*preview.height)
}
preview.onpointercancel=()=>{drag=null;review()}
preview.onpointerup=e=>{
  if(!drag||!e.isPrimary)return
  const [x,y]=drag.start,[u,v]=relative(e),item=pages[index],[a,b,w,h]=item.crop
  if(Math.abs(u-x)*w>.05&&Math.abs(v-y)*h>.05)item.crop=[a+Math.min(u,x)*w,b+Math.min(v,y)*h,Math.abs(u-x)*w,Math.abs(v-y)*h]
  drag=null
  review()
}

async function raster(n){
  if(!source){
    const c=await photo(pages[n],2200)
    const ratio=842/Math.max(c.width,c.height)
    return {c,w:c.width*ratio,h:c.height*ratio}
  }
  const page=await source.getPage(n+1)
  const dimensions=page.getViewport({scale:1})
  const viewport=page.getViewport({scale:2200/Math.max(dimensions.width,dimensions.height)})
  const c=surface(viewport.width,viewport.height)
  await page.render({canvas:c,viewport,background:'white'}).promise
  return {c,w:dimensions.width,h:dimensions.height}
}
function addText(page,result,font,supported,c,w,h){
  const sx=w/c.width,sy=h/c.height
  for(const block of result.blocks||[])for(const paragraph of block.paragraphs)
    for(const line of paragraph.lines){
      const {x0,x1,y0,y1}=line.bbox
      const text=Array.from(line.words.map(word=>word.text).join(' ')).filter(ch=>supported.has(ch.codePointAt(0))).join('').trim()
      if(!text||x1<=x0||y1<=y0)continue
      const size=Math.min((y1-y0)*sy*1.18,(x1-x0)*sx/font.widthOfTextAtSize(text,1))
      page.drawText(text,{font,size,x:x0*sx,y:h-y1*sy,opacity:0})
    }
}
function controls(busy){
  running=busy
  $('acquire').inert=$('ocrRange').inert=busy
  $('scanProgress').hidden=$('stopScan').hidden=!busy
  $('close').disabled=$('scanRun').disabled=busy
}
function check(){if(cancelled)throw Error('Cancelled')}
$('stopScan').onclick=()=>{cancelled=true;abort?.(Error('Cancelled'))}
$('scanRun').onclick=async()=>{
  if(running)return
  invalidate()
  cancelled=false
  controls(true)
  $('stopScan').scrollIntoView({block:'nearest'})
  const meter=$('scanProgress')
  meter.value=0
  let step=0,total=1
  try{
    const list=source?pageOrder($('scanRange').value,source.numPages):pages.map((_,i)=>i)
    total=list.length
    if(!total)throw Error('Add a photo first.')
    const recognize=source||$('useOcr').checked
    const result=await PDFDocument.create()
    const font=await result.embedFont(StandardFonts.Helvetica)
    const supported=new Set(font.getCharacterSet())
    const text=[]
    let bytes=0
    const interrupted=new Promise((_,reject)=>{abort=reject})
    interrupted.catch(()=>{})
    if(recognize){
      status('Loading offline English OCR…')
      const local=file=>new URL(file,location.href).href
      const initializing=window.Tesseract.createWorker('eng',1,{
        workerPath:local('./worker.min.js'),workerBlobURL:false,
        corePath:local('./tesseract-core-lstm.wasm.js'),langPath:local('./'),
        gzip:false,cacheMethod:'none',
        logger:event=>{if(event.status==='recognizing text'&&running)meter.value=(step+event.progress)/total},
        errorHandler:()=>abort?.(Error('English OCR failed. Try a smaller page.'))
      })
      try{worker=await Promise.race([initializing,interrupted])}
      catch(e){initializing.then(w=>w.terminate()).catch(()=>{});throw e}
    }
    for(step=0;step<total;step++){
      check()
      const n=list[step]
      status('Processing page '+(step+1)+' of '+total+'…')
      const {c,w,h}=await raster(n)
      check()
      const jpeg=await encode(c)
      bytes+=jpeg.size
      if(bytes>34000000)throw Error('Scan too large. Choose fewer pages.')
      const image=await result.embedJpg(await jpeg.arrayBuffer())
      await image.embed()
      const page=result.addPage([w,h])
      page.drawImage(image,{x:0,y:0,width:w,height:h})
      if(recognize){
        const {data}=await Promise.race([worker.recognize(c,{}, {text:true,blocks:true}),interrupted])
        check()
        addText(page,data,font,supported,c,w,h)
        text.push(data.text.trim())
      }
      c.width=0
      meter.value=(step+1)/total
      await new Promise(resolve=>setTimeout(resolve,0))
    }
    check()
    status('Building PDF…')
    const pdf=await result.save()
    check()
    if(pdf.length>36000000)throw Error('Output exceeds 36 MB. Try fewer pages.')
    output=pdf
    const transcript=text.join('\n\n').trim()
    $('words').value=transcript
    $('words').hidden=$('copyWords').hidden=!transcript
    $('transcript').querySelector('h3').hidden=!transcript
    $('transcript').hidden=false
    status(recognize&&!transcript?'No text detected. You can save an image PDF.':total+' page'+(total===1?'':'s')+' ready · '+(pdf.length/1000000).toFixed(2)+' MB')
    $('transcript').scrollIntoView({block:'nearest'})
  }catch(e){status(cancelled?'Processing cancelled.':e.message||'Scan failed. Try fewer pages.')}
  finally{
    abort=null
    worker?.terminate()
    worker=null
    controls(false)
  }
}
$('saveScan').onclick=async()=>{
  if(!output)return
  try{
    const url=await new Promise((resolve,reject)=>{
      const reader=new FileReader()
      reader.onload=()=>resolve(reader.result)
      reader.onerror=()=>reject(Error('Could not prepare PDF.'))
      reader.readAsDataURL(new Blob([output],{type:'application/pdf'}))
    })
    if(!window.Studio.save(url.split(',')[1]))throw Error('Save unavailable. Try again.')
  }catch(e){status(e.message)}
}
$('copyWords').onclick=async()=>{
  try{await navigator.clipboard.writeText($('words').value);status('Text copied.')}
  catch{$('words').focus();$('words').select();status('Text selected. Use Copy in the selection menu.')}
}
