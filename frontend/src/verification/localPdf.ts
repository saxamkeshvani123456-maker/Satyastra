import type { PDFDocumentProxy, PDFDocumentLoadingTask } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

export type { PDFDocumentProxy }
export async function openLocalPdf(file:File,signal:AbortSignal):Promise<PDFDocumentLoadingTask> {
  const bytes=new Uint8Array(await file.arrayBuffer())
  signal.throwIfAborted()
  if(!new TextDecoder().decode(bytes.subarray(0,1024)).includes('%PDF-')) throw new Error('This file does not contain a PDF document.')
  const pdf=await import('pdfjs-dist')
  signal.throwIfAborted()
  pdf.GlobalWorkerOptions.workerSrc=workerUrl
  const task=pdf.getDocument({data:bytes,enableXfa:false,useSystemFonts:true,
    cMapUrl:import.meta.env.BASE_URL+'pdf-assets/cmaps/', cMapPacked:true,
    standardFontDataUrl:import.meta.env.BASE_URL+'pdf-assets/standard_fonts/',
    wasmUrl:import.meta.env.BASE_URL+'pdf-assets/wasm/',iccUrl:import.meta.env.BASE_URL+'pdf-assets/iccs/',
  })
  return task
}
