/** Common package adapters. Existing cache formats and installations stay intact. */
import {install,packageStatus} from './package';
import {germanStatus,installGerman} from './de-package';
import {englishPackage} from './en-package';
import type {LanguagePackage,ProfileLanguage} from './languages';
export const languagePackages:Record<ProfileLanguage,LanguagePackage>={
 fr:{status:packageStatus,install:progress=>install((n,total)=>progress('Загрузка '+Math.round(n/total*100)+' %'))},
 de:{status:()=>germanStatus(document.baseURI),install:progress=>installGerman(document.baseURI,progress)},
 en:{status:()=>englishPackage.status(document.baseURI),install:progress=>englishPackage.install(document.baseURI,progress)},
};
