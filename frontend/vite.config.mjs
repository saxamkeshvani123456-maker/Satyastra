import { defineConfig } from 'vite'
import { readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

const pdfRoot = dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'))
const resources = new Map(['cmaps','standard_fonts','wasm','iccs'].flatMap(directory =>
  readdirSync(join(pdfRoot,directory),{withFileTypes:true})
    .filter(entry=>entry.isFile())
    .map(entry=>['pdf-assets/'+directory+'/'+entry.name,join(pdfRoot,directory,entry.name)])
))

export default defineConfig({
  server:{proxy:{'/api':{target:'http://127.0.0.1:8000',changeOrigin:false}}},
  plugins:[{
    name:'local-pdf-resources',
    configureServer(server){
      server.middlewares.use((request,response,next)=>{
        const path=resources.get(request.url?.slice(1).split('?')[0])
        if(!path)return next()
        response.setHeader('Content-Type',path.endsWith('.wasm')?'application/wasm':'application/octet-stream')
        response.end(readFileSync(path))
      })
    },
    generateBundle(){
      for(const [fileName,path] of resources) this.emitFile({type:'asset',fileName,source:readFileSync(path)})
    },
  }],
})
