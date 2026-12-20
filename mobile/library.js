const $=id=>document.getElementById(id)
const normalize=s=>s.toLowerCase().replace(/\s+/g,' ').trim()
const label=id=>localStorage.getItem('name-'+id)||'Saved PDF'
const saveKey='studio-catalog-1'
let catalog=JSON.parse(localStorage.getItem(saveKey)||'{"folders":[],"items":{}}')
const info=id=>catalog.items[id]||{}
let ids=[],favorites=false,selected='',editing='',nonce=0,delay,job,api
const visible=()=>!$('catalog').hidden
const report=text=>{$('libStatus').textContent=text}
const button=(text,cls,click)=>{
  const el=document.createElement('button')
  el.className=cls;el.textContent=text;el.onclick=click
  return el
}
function commit(next){
  try{localStorage.setItem(saveKey,JSON.stringify(next));catalog=next;return true}
  catch{api.tell('Could not save changes. Check storage.');return false}
}
function patch(id,changes){
  return commit({...catalog,items:{...catalog.items,[id]:{...info(id),...changes}}})
}
function options(el,entries,value){
  el.replaceChildren(...entries.map(([id,text])=>new Option(text,id)))
  el.value=entries.some(([id])=>id===value)?value:''
}
function filters(){
  const folders=catalog.folders.map(f=>[f.id,f.name])
  const tags=[...new Set(ids.flatMap(id=>info(id).tags||[]))].sort()
  options($('folders'),[['','All folders'],['none','Unfiled'],...folders],$('folders').value)
  options($('tagList'),[['','All tags'],...tags.map(t=>[t,t])],$('tagList').value)
  $('changeFolder').hidden=!folders.some(([id])=>id===$('folders').value)
  $('every').setAttribute('aria-pressed',String(!favorites))
  $('stars').setAttribute('aria-pressed',String(favorites))
  $('libTab').textContent='Library'+(ids.length?' · '+ids.length:'')
}
function folderName(id){return catalog.folders.find(f=>f.id===info(id).folder)?.name||''}
function row(id,hit){
  const entry=document.createElement('div')
  entry.className='entry'
  const open=button('','openFile',()=>api.open(id,hit?.page))
  const name=document.createElement('strong'),meta=document.createElement('small')
  name.textContent=label(id)
  const m=info(id),position=localStorage.getItem('position-'+id)
  meta.textContent=[folderName(id),position?'Page '+position:'',m.size?Math.ceil(m.size/1024)+' KB':'',...(m.tags||[]).map(t=>'#'+t)].filter(Boolean).join(' · ')||'Saved on device'
  open.append(name,meta)
  if(hit){
    const snippet=document.createElement('span')
    snippet.className='hit'
    snippet.textContent='Page '+hit.page+' · '+hit.text
    open.append(snippet)
  }
  const star=button(m.star?'★':'☆','favorite',()=>{
    if(patch(id,{star:!m.star}))draw()
  })
  star.setAttribute('aria-label','Favorite '+label(id))
  star.setAttribute('aria-pressed',String(!!m.star))
  const edit=button('⋯','more',()=>editFile(id))
  edit.setAttribute('aria-label','Organize '+label(id))
  entry.append(open,star,edit)
  return entry
}
export function cancel(){
  nonce++
  clearTimeout(delay)
  if(job){job.destroy().catch(()=>{});job=null}
}
async function searchText(list,q,ticket,rows){
  let skipped=0
  for(const [i,id] of list.entries()){
    if(ticket!==nonce)return
    report('Searching PDF '+(i+1)+' of '+list.length+'…')
    let task
    try{
      const file=await api.files('get',id)
      const bytes=await file.arrayBuffer()
      if(ticket!==nonce)return
      task=job=api.pdf.getDocument({data:bytes,isEvalSupported:false})
      const doc=await task.promise
      for(let n=1;n<=doc.numPages;n++){
        if(ticket!==nonce)return
        const page=await doc.getPage(n)
        const content=await page.getTextContent()
        const text=content.items.map(item=>item.str||'').join(' ').replace(/\s+/g,' ')
        page.cleanup()
        const pos=text.toLowerCase().indexOf(q)
        if(pos!==-1){
          if(ticket===nonce){
            const match=row(id,{page:n,text:text.slice(Math.max(0,pos-28),pos+q.length+45)})
            if(rows.has(id))rows.get(id).replaceWith(match)
            else $('library').append(match)
          }
          break
        }
      }
    }catch{skipped++}
    finally{
      if(task&&job===task){job=null;await task.destroy().catch(()=>{})}
    }
  }
  if(ticket===nonce)report($('library').childElementCount+' matches'+(skipped?' · '+skipped+' locked or unreadable':''))
}
function draw(){
  cancel()
  if($('home').hidden)return
  filters()
  const full=visible(),folder=$('folders').value,tag=$('tagList').value
  const q=full?normalize($('libQuery').value):''
  const mode=full?$('sortFiles').value:'recent'
  const selection=ids.filter(id=>{
    const m=info(id)
    return !full||((!favorites||m.star)&&(!folder||(m.folder||'none')===folder)&&(!tag||m.tags?.includes(tag)))
  }).sort((a,b)=>mode==='name'?label(a).localeCompare(label(b)):mode==='size'?(info(b).size||0)-(info(a).size||0):(info(b).time||0)-(info(a).time||0))
  const direct=selection.filter(id=>
    normalize([label(id),folderName(id),...(info(id).tags||[])].join(' ')).includes(q))
  const rows=new Map(direct.map(id=>[id,row(id)]))
  $('library').replaceChildren(...rows.values())
  report(direct.length+' of '+ids.length+' saved PDFs')
  if(q&&selection.length&&$('inText').checked){
    report('Checking saved PDFs…')
    const ticket=nonce
    delay=setTimeout(()=>searchText(selection,q,ticket,rows),350)
  }
}
export function refresh(keys){
  ids=keys
  draw()
}
export function touch(id,size){
  patch(id,{time:Date.now(),size})
}
export function remove(id){
  const items={...catalog.items}
  delete items[id]
  commit({...catalog,items})
}
function tab(full){
  $('landing').hidden=full
  $('catalog').hidden=!full
  $('homeTab').setAttribute('aria-pressed',String(!full))
  $('libTab').setAttribute('aria-pressed',String(full))
  $('home').scrollTop=0
  draw()
}
export function back(){
  if(!visible())return false
  tab(false)
  return true
}
function editFile(id){
  selected=id
  $('fileLabel').textContent=label(id)
  options($('fileFolder'),[['','Unfiled'],...catalog.folders.map(f=>[f.id,f.name])],info(id).folder)
  $('fileTags').value=(info(id).tags||[]).join(', ')
  $('dropCopy').textContent='Remove saved copy'
  api.panel('filePanel','Organize PDF')
}
function folderDialog(id){
  editing=id
  $('folderName').value=catalog.folders.find(f=>f.id===id)?.name||''
  $('dropFolder').hidden=!id
  api.panel('folderPanel',id?'Edit folder':'New folder')
}
function done(){
  document.querySelector('dialog').close()
  draw()
}
function resetFilters(){
  favorites=false
  for(const id of ['libQuery','folders','tagList'])$(id).value=''
}
export function connect(context){
  api=context
  $('libTab').onclick=()=>tab(true)
  $('homeTab').onclick=()=>tab(false)
  $('every').onclick=()=>{resetFilters();draw()}
  $('stars').onclick=()=>{favorites=!favorites;draw()}
  $('libQuery').oninput=draw
  for(const id of ['sortFiles','folders','tagList','inText'])$(id).onchange=draw
  $('saveMeta').onclick=()=>{
    const tags=[...new Set($('fileTags').value.split(',').map(t=>normalize(t).replace(/^#/,'')).filter(Boolean))]
    if(patch(selected,{folder:$('fileFolder').value,tags}))done()
  }
  $('dropCopy').onclick=async()=>{
    if($('dropCopy').textContent!=='Confirm removal'){
      $('dropCopy').textContent='Confirm removal'
      return
    }
    document.querySelector('dialog').close()
    await api.unpin(selected)
  }
  $('addFolder').onclick=()=>folderDialog('')
  $('changeFolder').onclick=()=>folderDialog($('folders').value)
  $('saveFolder').onclick=()=>{
    const name=$('folderName').value.trim()
    if(!name||catalog.folders.some(f=>f.id!==editing&&normalize(f.name)===normalize(name))){
      $('error').textContent='Choose a unique folder name.'
      return
    }
    const id=editing||Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-')
    const folders=catalog.folders.filter(f=>f.id!==id).concat({id,name}).sort((a,b)=>a.name.localeCompare(b.name))
    if(commit({...catalog,folders})){filters();$('folders').value=id;done()}
  }
  $('dropFolder').onclick=()=>{
    const items={...catalog.items}
    for(const [id,m] of Object.entries(items))if(m.folder===editing)items[id]={...m,folder:''}
    if(commit({folders:catalog.folders.filter(f=>f.id!==editing),items}))done()
  }
  $('importFiles').onchange=async e=>{
    const input=e.target,queue=Array.from(input.files)
    input.value='';input.disabled=true
    const folder=$('folders').value
    let count=0,duplicates=0
    for(const file of queue){
      try{
        if(file.size>32000000)continue
        const bytes=await file.arrayBuffer()
        if(!new TextDecoder().decode(bytes.slice(0,1024)).includes('%PDF-'))continue
        const hash=await crypto.subtle.digest('SHA-256',bytes)
        const id='studio-'+Array.from(new Uint8Array(hash)).join('-')
        if(ids.includes(id)){duplicates++;continue}
        await api.files('put',file,id)
        ids.push(id)
        localStorage.setItem('name-'+id,file.name)
        patch(id,{size:file.size,time:Date.now(),folder:folder==='none'?'':folder})
        count++
      }catch{api.tell('Could not import '+file.name)}
    }
    input.disabled=false
    favorites=false;$('tagList').value='';$('libQuery').value=''
    draw()
    report(count+' added · '+duplicates+' duplicates · '+(queue.length-count-duplicates)+' skipped')
  }
  window.refreshLock=()=>{
    const supported=!!window.Studio?.lockEnabled
    const enabled=supported&&window.Studio.lockEnabled()
    $('privacyBtn').classList.toggle('active',enabled)
    $('toggleLock').disabled=!supported
    $('toggleLock').textContent=enabled?'Disable app lock':'Enable app lock'
    $('lockStatus').textContent=supported?(enabled?'App lock is on.':'App lock is off.'):'Available in the Android app.'
  }
  $('privacyBtn').onclick=()=>{window.refreshLock();api.panel('privacy','App lock')}
  $('toggleLock').onclick=()=>window.Studio.toggleLock()
  window.refreshLock()
}
