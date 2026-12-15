// Some mobile viewers dispatch an ordinary click even after a stationary
// long press. Start a word selection on hold, retaining taps for lookup and
// vertical swipes for scrolling. A drag after the hold extends the selection.
export function touchSelection(layer:HTMLElement,
  offsetAt:(x:number,y:number)=>number|undefined,
  wordAt:(offset:number)=>{start:number;end:number}|undefined,
  rangeFor:(a:number,b:number)=>Range|undefined){
  let timer=0,held=false,x=0,y=0;
  let word:{start:number;end:number}|undefined;
  const cancel=()=>{clearTimeout(timer);held=false;word=undefined;};
  function select(start:number,end:number){
    const range=rangeFor(start,end),selection=getSelection();
    if(!range||!selection)return false;
    selection.removeAllRanges();selection.addRange(range);
    return true;
  }
  layer.addEventListener('touchstart',event=>{
    cancel();
    if(event.touches.length!==1||layer.parentElement?.hasAttribute('data-point'))return;
    const touch=event.touches[0];x=touch.clientX;y=touch.clientY;
    const offset=offsetAt(x,y);
    if(offset===undefined)return;
    word=wordAt(offset);if(!word)return;
    timer=window.setTimeout(()=>{
      if(!word||!layer.isConnected)return;
      const selection=getSelection();
      if(selection&&!selection.isCollapsed&&layer.contains(selection.anchorNode))return;
      held=select(word.start,word.end);
    },450);
  },{passive:true});
  layer.addEventListener('touchmove',event=>{
    if(!word||event.touches.length!==1)return;
    const touch=event.touches[0];
    if(!held){
      if(Math.hypot(touch.clientX-x,touch.clientY-y)>8)cancel();
      return;
    }
    event.preventDefault();
    const offset=offsetAt(touch.clientX,touch.clientY);
    if(offset!==undefined)select(Math.min(word.start,offset),Math.max(word.end,offset));
  },{passive:false});
  layer.addEventListener('touchend',event=>{
    if(held)event.preventDefault();
    cancel();
  },{passive:false});
  layer.addEventListener('touchcancel',cancel,{passive:true});
  return cancel;
}
