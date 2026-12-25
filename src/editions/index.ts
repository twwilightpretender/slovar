import type { LessonPack } from '../core/study-pack';
import catalogue from './catalogue.json';

export interface Edition {
  id:string;
  title:string;
  language:'en'|'fr'|'de';
  author:string;
  year:number;
  level:'A1'|'A2'|'B1'|'B2'|'C1'|'C2';
  theme:string;
  translation?:string;
  source:string;
  rights:string;
  text:string;
  question:string;
  answer:string;
  focus:string;
  lesson:LessonPack;
}
export const editions=catalogue as Edition[];
