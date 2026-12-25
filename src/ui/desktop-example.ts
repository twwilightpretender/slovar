// A self-contained first reading. No dictionary lookup or reader documents
// are needed, so trying the example leaves an empty library ready to restore.
export const sampleTitle='A winter gift';
export const sentences=[
 ['A ginger cat sat by the window.', 'У окна сидел рыжий кот.'],
 ['A sparrow landed on the snowy sill.', 'На заснеженный подоконник опустился воробей.'],
 ['The cat pushed a crumb of bread through the gap.', 'Кот протолкнул в щель хлебную крошку.'],
 ['The sparrow left a feather in return.', 'В ответ воробей оставил пёрышко.'],
] as const;

// Literal, in-context glosses. The two words of "in return" are a single
// selection so neither half is taught as a phrase on its own.
type Gloss={ru:string;hint?:string;feature?:boolean};
export const vocabulary:Record<string,Gloss>={
 a:{ru:'неопределённый артикль'},
 ginger:{ru:'рыжий',feature:true},
 cat:{ru:'кот'},
 sat:{ru:'сидел',hint:'sit → sat'},
 by:{ru:'у, рядом с'},
 the:{ru:'определённый артикль'},
 window:{ru:'окно'},
 sparrow:{ru:'воробей',feature:true},
 landed:{ru:'опустился',hint:'land → landed'},
 on:{ru:'на'},
 snowy:{ru:'заснеженный'},
 sill:{ru:'подоконник',hint:'window sill',feature:true},
 pushed:{ru:'протолкнул',hint:'push → pushed'},
 crumb:{ru:'крошка',feature:true},
 of:{ru:'из',hint:'a crumb of bread — хлебная крошка'},
 bread:{ru:'хлеб'},
 through:{ru:'через'},
 gap:{ru:'щель'},
 left:{ru:'оставил',hint:'leave → left'},
 feather:{ru:'перо, пёрышко',feature:true},
 'in return':{ru:'в ответ, взамен'},
};
