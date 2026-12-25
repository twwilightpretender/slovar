// Bundle local OCR assets only for the desktop build. Do not copy npm package
// directories, which also contain legacy models, sample images and sourcemaps.
import {copyFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';

if(!process.argv[2])throw Error('Usage: node tools/desktop-ocr.mjs <desktop output>');
const dest=resolve(process.argv[2],'assets/ocr');
mkdirSync(dest,{recursive:true});
const copy=(file,name)=>copyFileSync(resolve('node_modules',file),join(dest,name));
copy('tesseract.js/dist/worker.min.js','worker.min.js');
copy('tesseract.js/dist/worker.min.js.LICENSE.txt','worker.min.js.LICENSE.txt');
copy('tesseract.js/LICENSE.md','tesseract-license.txt');
copy('tesseract.js-core/LICENSE','tesseract-core-license.txt');
for(const kind of ['','simd-','relaxedsimd-']){
  const name='tesseract-core-'+kind+'lstm.wasm.js';
  copy('tesseract.js-core/'+name,name);
}
for(const lang of ['eng','rus','fra','deu']){
  const name=lang+'.traineddata.gz';
  copy('@tesseract.js-data/'+lang+'/4.0.0_best_int/'+name,name);
}
writeFileSync(join(dest,'NOTICE.txt'),`Tesseract.js and Tesseract.js-core are distributed under the Apache License 2.0.
https://github.com/naptha/tesseract.js
https://github.com/naptha/tesseract.js-core
Tesseract 4.0 LSTM trained data (English, German, French, Russian)
https://github.com/tesseract-ocr/tessdata_best
https://github.com/naptha/tessdata
Language package wrappers (@tesseract.js-data 1.0.0) by Balearica, MIT.
`);
