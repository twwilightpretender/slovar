import {tr} from './locale';
import './desktop-text-dialog.css';

export function ask(title:string,initial:string,multiline:boolean):Promise<string|null>{
  if(document.getElementById('desktop-text-dialog'))return Promise.resolve(null);
  const dialog=document.createElement('dialog'),form=document.createElement('form');
  dialog.id='desktop-text-dialog';
  const heading=document.createElement('label');
  heading.textContent=title;
  heading.id='desktop-text-title';
  dialog.setAttribute('aria-labelledby',heading.id);
  const input=document.createElement(multiline?'textarea':'input');
  input.id=heading.htmlFor='desktop-text-value';
  input.value=initial;
  input.autofocus=true;
  const footer=document.createElement('footer');
  const cancel=document.createElement('button'),save=document.createElement('button');
  cancel.type='button';cancel.textContent=tr('Отмена');cancel.className='chip';
  save.type='submit';save.textContent=tr('Сохранить');save.className='chip';
  footer.append(cancel,save);form.append(heading,input,footer);dialog.append(form);
  return new Promise(resolve=>{
    let result:string|null=null;
    cancel.onclick=()=>dialog.close();
    form.onsubmit=event=>{event.preventDefault();result=input.value;dialog.close();};
    dialog.onclose=()=>{dialog.remove();resolve(result);};
    dialog.onkeydown=event=>{
      // Existing document shortcuts must not change the document being edited.
      event.stopPropagation();
      if(multiline&&event.key==='Enter'&&(event.ctrlKey||event.metaKey)&&!event.isComposing){
        event.preventDefault();form.requestSubmit();
      }
    };
    document.body.append(dialog);
    dialog.showModal();
    input.select();
  });
}
