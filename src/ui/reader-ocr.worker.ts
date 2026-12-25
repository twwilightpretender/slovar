import {createWorker,OEM,PSM,type Worker as Recognizer} from 'tesseract.js';

// This dedicated worker owns one recognition session. Closing the dialog
// tears down the whole session, including an engine still loading its model.
let engine:Recognizer|undefined;
const root=new URL('/assets/ocr/',self.location.href).href;
const failed=()=>self.postMessage({type:'error'});
self.onmessage=async({data}:MessageEvent<{model:string;image:Blob}>)=>{
  try{
    if(!engine){
      engine=await createWorker(data.model,OEM.LSTM_ONLY,{
        workerPath:root+'worker.min.js',corePath:root,langPath:root,
        workerBlobURL:false,cacheMethod:'none',gzip:true,errorHandler:failed,
        logger:({status,progress})=>{
          if(status==='recognizing text')self.postMessage({type:'progress',progress});
        }
      });
      await engine.setParameters({tessedit_pageseg_mode:PSM.AUTO,user_defined_dpi:'225'});
    }
    const result=await engine.recognize(data.image);
    self.postMessage({type:'done',text:result.data.text});
  }catch{failed();}
};
