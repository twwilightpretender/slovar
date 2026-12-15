import type {Paper} from './reader-appearance';

// Keep PDF.js's pixels intact. Only the displayed bitmap changes, so the text
// layer, selection ranges and annotation coordinates survive a color change.
export function pdfPaper(canvas:HTMLCanvasElement, images:ArrayLike<number>|null){
  let source:HTMLCanvasElement|undefined;
  const {width,height}=canvas;
  return ({background,lightInk,preserveImages}:Paper)=>{
    const ctx=canvas.getContext('2d')!;
    if(!source){
      if(!background)return;
      source=document.createElement('canvas');
      source.width=width;source.height=height;
      source.getContext('2d')!.drawImage(canvas,0,0);
    }
    ctx.save();
    ctx.resetTransform();
    ctx.drawImage(source,0,0);
    if(background){
      if(lightInk){
        // Reverse luminance, then map black to the chosen paper color.
        ctx.globalCompositeOperation='difference';ctx.fillStyle='white';ctx.fillRect(0,0,width,height);
      }
      ctx.globalCompositeOperation=lightInk?'screen':'multiply';
      ctx.fillStyle=background;ctx.fillRect(0,0,width,height);
      if(preserveImages&&images?.length){
        // PDF.js recordImages gives three normalized corners per image.
        ctx.globalCompositeOperation='source-over';
        ctx.beginPath();
        for(let i=0;i+5<images.length;i+=6){
          const x=images[i]*width,y=images[i+1]*height;
          const a=images[i+2]*width,b=images[i+3]*height,c=images[i+4]*width,d=images[i+5]*height;
          ctx.moveTo(x,y);ctx.lineTo(a,b);ctx.lineTo(a+c-x,b+d-y);ctx.lineTo(c,d);ctx.closePath();
        }
        ctx.clip();ctx.drawImage(source,0,0);
      }
    }else source=undefined;
    ctx.restore();
  };
}
