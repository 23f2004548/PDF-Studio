// One isolated worker per operation. Never send filenames or passwords to logs.
importScripts('./qpdf.js')
self.onmessage=async({data:{bytes,password}})=>{
  try{
    const q=await Module({noInitialRun:true,locateFile:()=>new URL('qpdf.wasm',self.location.href).href,print:()=>{},printErr:()=>{}})
    q.FS.writeFile('/in.pdf',bytes)
    const owner=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('')
    const flags=password?['--encrypt',password,owner,'256','--']:['--object-streams=generate','--recompress-flate','--compression-level=9']
    const code=q.callMain([...flags,'/in.pdf','/out.pdf'])
    if(code!==0&&code!==3)throw Error()
    const out=q.FS.readFile('/out.pdf')
    self.postMessage(out,[out.buffer])
  }catch{self.postMessage(null)}
}
