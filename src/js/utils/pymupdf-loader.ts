import { WasmProvider } from './wasm-provider.js';
import type {
  PyMuPDFInstance,
  PyMuPDFCompressOptions,
  PyMuPDFExtractTextOptions,
  PyMuPDFRasterizeOptions,
} from '@/types';

import { trText } from '../i18n/i18n.js';

let cachedPyMuPDF: PyMuPDFInstance | null = null;
let loadPromise: Promise<PyMuPDFInstance> | null = null;

export interface PyMuPDFInterface {
  load(): Promise<void>;
  compressPdf(
    file: Blob,
    options: PyMuPDFCompressOptions
  ): Promise<{ blob: Blob; compressedSize: number }>;
  convertToPdf(file: Blob, ext: string): Promise<Blob>;
  extractText(file: Blob, options?: PyMuPDFExtractTextOptions): Promise<string>;
  extractImages(file: Blob): Promise<Array<{ data: Uint8Array; ext: string }>>;
  extractTables(file: Blob): Promise<unknown[]>;
  toSvg(file: Blob, pageNum: number): Promise<string>;
  renderPageToImage(file: Blob, pageNum: number, scale: number): Promise<Blob>;
  getPageCount(file: Blob): Promise<number>;
  rasterizePdf(
    file: Blob | File,
    options: PyMuPDFRasterizeOptions
  ): Promise<Blob>;
}

// pdf2docx gives table cells a white fill that hides images placed behind
// text (e.g. letterhead logos). White on a white page draws nothing, so drop it.
async function stripWhiteCellShading(docx: Blob): Promise<Blob> {
  const JSZip = (await import('jszip')).default;
  const zip = await JSZip.loadAsync(docx);
  const doc = zip.file('word/document.xml');
  if (!doc) return docx;
  const xml = await doc.async('string');
  const cleaned = xml.replace(/<w:shd w:fill="ffffff"\/>/gi, '');
  if (cleaned === xml) return docx;
  zip.file('word/document.xml', cleaned);
  return zip.generateAsync({
    type: 'blob',
    mimeType:
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
}

export async function loadPyMuPDF(): Promise<PyMuPDFInstance> {
  if (cachedPyMuPDF) {
    return cachedPyMuPDF;
  }

  if (loadPromise) {
    return loadPromise;
  }

  loadPromise = (async () => {
    if (!WasmProvider.isConfigured('pymupdf')) {
      throw new Error(
        trText(
          'PyMuPDF is not configured. Please configure it in Advanced Settings.'
        )
      );
    }
    if (!WasmProvider.isConfigured('ghostscript')) {
      throw new Error(
        trText(
          'Ghostscript is not configured. PyMuPDF requires Ghostscript for some operations. Please configure both in Advanced Settings.'
        )
      );
    }

    const pymupdfUrl = WasmProvider.getUrl('pymupdf')!;
    const normalizedPymupdf = pymupdfUrl.endsWith('/')
      ? pymupdfUrl
      : `${pymupdfUrl}/`;

    try {
      const wrapperUrl = `${normalizedPymupdf}dist/index.js`;
      const module = await import(/* @vite-ignore */ wrapperUrl);

      if (typeof module.PyMuPDF !== 'function') {
        throw new Error(
          trText('PyMuPDF module did not export expected PyMuPDF class.')
        );
      }

      const instance: PyMuPDFInstance = new module.PyMuPDF({
        assetPath: `${normalizedPymupdf}assets/`,
      });

      await instance.load();

      const pdfToDocx = instance.pdfToDocx.bind(instance);
      instance.pdfToDocx = async (file) =>
        stripWhiteCellShading(await pdfToDocx(file));
      cachedPyMuPDF = instance;

      console.log('[PyMuPDF Loader] Successfully loaded from CDN');
      return cachedPyMuPDF;
    } catch (error: unknown) {
      loadPromise = null;
      const msg = error instanceof Error ? error.message : String(error);
      throw new Error(
        trText('Failed to load PyMuPDF from CDN: {{msg}}', { msg }),
        {
          cause: error,
        }
      );
    }
  })();

  return loadPromise;
}

export function isPyMuPDFAvailable(): boolean {
  return (
    WasmProvider.isConfigured('pymupdf') &&
    WasmProvider.isConfigured('ghostscript')
  );
}

export function clearPyMuPDFCache(): void {
  cachedPyMuPDF = null;
  loadPromise = null;
}
