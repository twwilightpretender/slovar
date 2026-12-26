const names:Record<string,string>={'Басни':'Fables','Природа':'Nature','Готика':'Gothic','Детективы':'Mystery','Философия':'Philosophy','Сказки':'Fairy tales','Поэзия':'Poetry',
  'Детство':'Childhood','Приключения':'Adventures','Семья':'Family','Язык':'Language','Образование':'Education',
  'Театр':'Theatre','Сонеты':'Sonnets','Проза':'Prose','Драма':'Drama','Комедия':'Comedy','Трагедия':'Tragedy','Город':'City life','Путешествия':'Travel','Наука':'Science','Искусство':'Art','Мастерская':'Crafts'};
export const genreEnglish=(theme:string)=>names[theme]??theme;
export const levels=['A1','A2','B1','B2','C1','C2'];
export function readingMinutes(text:string,level:string){
  const words=text.match(/[\p{L}\p{M}]+/gu)?.length??0;
  return Math.max(1,Math.ceil(words/[50,60,75,90,110,120][Math.max(0,levels.indexOf(level))]));
}
