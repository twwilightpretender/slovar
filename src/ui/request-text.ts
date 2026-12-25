// Electron has no window.prompt. Keep native browser prompts on the web.
export async function requestText(title:string,initial='',multiline=false):Promise<string|null>{
  if(import.meta.env.MODE!=='desktop')return window.prompt(title,initial);
  return (await import('./desktop-text-dialog')).ask(title,initial,multiline);
}
