import type { LessonPack } from '../core/study-pack';
import catalogue from './catalogue.json';

export interface Edition {
  id:string;
  title:string;
  language:'en'|'fr'|'de';
  author:string;
  year:number;
  source:string;
  rights:string;
  text:string;
  question:string;
  answer:string;
  focus:string;
  lesson:LessonPack;
}
export const editions=catalogue as Edition[];
