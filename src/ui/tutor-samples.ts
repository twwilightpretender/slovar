import {buildCourse} from '../core/tutor-course';
import type {Flashcard} from '../core/flashcards';
import type {TutorLanguage} from '../core/tutor-plan';
import {marks} from './book-words';

// Short original lessons let the course work before the first import.
const texts={
 en:['The night library',`Chapter 1 · A little light
Every night a little cat sits by the window of the library. He watches the last train cross the bridge. Tonight he sees a strange light between the books. The light moves slowly towards the door. The cat follows it across the silent room.

Chapter 2 · An open book
The light stops above an open book. A tiny train is waiting on the page. The cat touches the train with his paw. A whistle breaks the silence. Outside the window, the bridge has disappeared.`],
 fr:['La bibliothèque de nuit',`Chapitre 1 · Une petite lumière
Chaque soir, un petit chat regarde par la fenêtre de la bibliothèque. Il attend le dernier train sur le pont. Ce soir, une lumière étrange brille entre les livres. La lumière avance lentement vers la porte. Le chat la suit à travers la salle silencieuse.

Chapitre 2 · Un livre ouvert
La lumière s’arrête au-dessus d’un livre ouvert. Un train minuscule attend sur la page. Le chat touche le train avec sa patte. Un coup de sifflet rompt le silence. Dehors, le pont a disparu.`],
 de:['Die Nachtbibliothek',`Kapitel 1 · Ein kleines Licht
Jeden Abend sitzt eine kleine Katze am Fenster der Bibliothek. Sie wartet auf den letzten Zug auf der Brücke. Heute entdeckt sie ein seltsames Licht zwischen den Büchern. Das Licht wandert langsam zur Tür. Die Katze folgt ihm durch den stillen Saal.

Kapitel 2 · Ein offenes Buch
Das Licht bleibt über einem offenen Buch stehen. Auf der Seite wartet ein winziger Zug. Die Katze berührt den Zug mit ihrer Pfote. Ein Pfiff bricht die Stille. Draußen ist die Brücke verschwunden.`],
};
export const sampleName=(lang:TutorLanguage)=>texts[lang][0];
export function sampleCourse(lang:TutorLanguage,cards:Flashcard[],goal:number,signal:AbortSignal){
 const [title,text]=texts[lang];
 return buildCourse([{id:'sample-'+lang,title}],lang,cards,marks('reader-known-v1:'+lang),goal,async()=>text,signal);
}
