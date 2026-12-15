export const readingPatterns: {
  title: string;
  cards: {language: 'fr' | 'de'; front: string; back: string}[];
}[] = [
  {
    title: 'Французский · Связки и конструкции в научном тексте',
    cards: [
      {
        language: 'fr',
        front: 'ne … que',
        back: `только, лишь

L’auteur ne retient que deux objections.
Автор учитывает только два возражения.
Que стоит перед тем, что ограничено.`,
      },
      {
        language: 'fr',
        front: 'dans la mesure où',
        back: `поскольку

Dans la mesure où la définition varie, le débat reste ouvert.
Поскольку определение меняется, спор остаётся открытым.
Indicatif. Оборот может также обозначать степень.`,
      },
      {
        language: 'fr',
        front: 'pour autant que',
        back: `насколько, при условии что

Pour autant qu’on puisse en juger, ce terme est absent du manuscrit.
Насколько можно судить, этот термин в рукописи отсутствует.
Puisse стоит в subjonctif.`,
      },
      {
        language: 'fr',
        front: 'avoir beau + infinitif',
        back: `хотя, как ни

Le modèle a beau être élégant, il ne rend pas compte des exceptions.
Как ни изящна модель, она не объясняет исключений.
Изменяется avoir, за beau идёт инфинитив.`,
      },
      {
        language: 'fr',
        front: 'n’en … pas moins',
        back: `тем не менее, всё же

Incomplète, la preuve n’en demeure pas moins instructive.
Хотя доказательство неполно, оно всё же поучительно.
Оборот выражает уступку.`,
      },
      {
        language: 'fr',
        front: 'il s’agit de',
        back: `речь идёт о, дело касается

Dans ce chapitre, il s’agit de la mémoire collective.
В этой главе речь идёт о коллективной памяти.
Il s’agit de употребляется безлично.`,
      },
      {
        language: 'fr',
        front: 'en vertu de',
        back: `в силу, на основании

En vertu du principe de non-contradiction, ces thèses ne peuvent être vraies ensemble.
В силу закона непротиворечия оба тезиса не могут быть истинными одновременно.
Du = de + le.`,
      },
      {
        language: 'fr',
        front: 'faute de',
        back: `за неимением, из-за отсутствия

Faute de sources fiables, cette datation reste incertaine.
Из-за отсутствия надёжных источников точная датировка остаётся под вопросом.
Faute de указывает на нехватку.`,
      },
      {
        language: 'fr',
        front: 'bien que',
        back: `хотя, несмотря на то что

Bien que cette distinction soit classique, son usage reste controversé.
Хотя это разграничение традиционно, его применение вызывает споры.
После bien que ставится subjonctif.`,
      },
      {
        language: 'fr',
        front: 'alors que',
        back: `тогда как, в то время как

La chronique relate les faits, alors que le traité en analyse les causes.
Хроника излагает события, тогда как трактат разбирает их причины.
Здесь сопоставление с indicatif.`,
      },
      {
        language: 'fr',
        front: 'de sorte que',
        back: `так что, вследствие чего

Les définitions divergent, de sorte que la comparaison devient difficile.
Определения расходятся, так что сравнивать становится труднее.
Для следствия indicatif, для цели subjonctif.`,
      },
      {
        language: 'fr',
        front: 'à condition que',
        back: `при условии что

On peut retenir cette hypothèse, à condition qu’elle puisse être vérifiée.
Эту гипотезу можно принять при условии, что её можно проверить.
После à condition que ставится subjonctif.`,
      },
      {
        language: 'fr',
        front: 'à moins que',
        back: `если только не

Le passage est ironique, à moins que le narrateur ne cite une formule consacrée.
Отрывок ироничен, если только рассказчик не цитирует устоявшуюся формулу.
Здесь subjonctif и факультативное ne.`,
      },
      {
        language: 'fr',
        front: 'quitte à + infinitif',
        back: `пусть даже придётся, даже если придётся

L’auteur maintient sa distinction, quitte à redéfinir la notion de norme.
Автор сохраняет своё разграничение, даже если придётся заново определить понятие нормы.
Подлежащее у обоих действий одно.`,
      },
      {
        language: 'fr',
        front: 'encore faut-il que',
        back: `но нужно, однако требуется

La distinction est utile, encore faut-il qu’elle soit applicable.
Различие полезно, но нужно, чтобы его можно было применить.
Il faut que требует subjonctif. В faut-il подлежащее стоит после глагола.`,
      },
      {
        language: 'fr',
        front: 'à cet égard',
        back: `в этом отношении, в этой связи

À cet égard, la préface éclaire le choix des termes.
В этом отношении предисловие помогает понять выбор терминов.`,
      },
      {
        language: 'fr',
        front: 'il en va de même pour',
        back: `то же относится к, то же касается

Il en va de même pour les traductions anonymes.
То же относится к анонимным переводам.
Оборот отсылает к предыдущему суждению.`,
      },
      {
        language: 'fr',
        front: 'dès lors que',
        back: `раз, поскольку

Dès lors que le terme change de sens, l’argument doit être reformulé.
Раз термин меняет значение, довод нужно переформулировать.
Здесь dès lors que вводит основание.`,
      },
    ],
  },
  {
    title: 'Немецкий · Управление и конструкции в научном тексте',
    cards: [
      {
        language: 'de',
        front: 'jemandem helfen',
        back: `помогать кому-либо

Das Glossar hilft dem Leser, den Begriff einzuordnen.
Глоссарий помогает читателю понять, к какой категории относится понятие.
Helfen + Dat. Здесь dem Leser.`,
      },
      {
        language: 'de',
        front: 'es kommt darauf an',
        back: `важно, имеет значение

Es kommt darauf an, ob der Begriff im Text definiert wird.
Важно, определяется ли понятие в тексте.
Darauf отсылает к придаточному с ob.`,
      },
      {
        language: 'de',
        front: 'auf etwas hinweisen',
        back: `указывать на, обращать внимание на

Die Herausgeberin weist auf den Widerspruch im Manuskript hin.
Редактор указывает на противоречие в рукописи.
Auf + Akk. Здесь den Widerspruch.`,
      },
      {
        language: 'de',
        front: 'in etwas bestehen',
        back: `состоять в, заключаться в

Die Schwierigkeit besteht im Wechsel der Perspektive.
Трудность заключается в смене перспективы.
In + Dat. Im = in dem.`,
      },
      {
        language: 'de',
        front: 'sich auf etwas beziehen',
        back: `относиться к, ссылаться на

Das Pronomen bezieht sich auf den vorhergehenden Satz.
Местоимение относится к предыдущему предложению.
Auf + Akk. Здесь den vorhergehenden Satz.`,
      },
      {
        language: 'de',
        front: 'von etwas abhängen',
        back: `зависеть от

Die Deutung hängt vom historischen Kontext ab.
Интерпретация зависит от исторического контекста.
Von + Dat. Vom = von dem.`,
      },
      {
        language: 'de',
        front: 'von etwas ausgehen',
        back: `исходить из, предполагать

Die Analyse geht von einem engen Begriff der Freiheit aus.
Анализ исходит из узкого понимания свободы.
Von + Dat. Здесь einem engen Begriff.`,
      },
      {
        language: 'de',
        front: 'einer These widersprechen',
        back: `противоречить тезису, возражать против тезиса

Der Befund widerspricht der gängigen These.
Полученные данные противоречат распространённому тезису.
Widersprechen + Dat. Здесь der gängigen These.`,
      },
      {
        language: 'de',
        front: 'einem Argument folgen',
        back: `следить за ходом рассуждения, соглашаться с доводом

Ohne diese Definition kann man dem Argument kaum folgen.
Без этого определения трудно проследить ход рассуждения.
Folgen + Dat. Здесь dem Argument.`,
      },
      {
        language: 'de',
        front: 'sich mit etwas auseinandersetzen',
        back: `разбирать, критически рассматривать

Der Aufsatz setzt sich mit dem Freiheitsbegriff auseinander.
В статье разбирается понятие свободы.
Mit + Dat. Здесь dem Freiheitsbegriff.`,
      },
      {
        language: 'de',
        front: 'etwas von etwas unterscheiden',
        back: `отличать одно от другого, различать

Wir unterscheiden den Begriff von seinem Namen.
Мы отличаем понятие от его названия.
Den Begriff в Akk., после von стоит Dat.`,
      },
      {
        language: 'de',
        front: 'etwas als etwas auffassen',
        back: `понимать как, трактовать как

Der Autor fasst den Zweifel als einen methodischen Schritt auf.
Автор трактует сомнение как методический шаг.
Оборот с als здесь в Akk., как и den Zweifel.`,
      },
      {
        language: 'de',
        front: 'es handelt sich um etwas',
        back: `речь идёт о, имеется в виду

Es handelt sich um einen Einwand gegen den Schluss.
Речь идёт о возражении против вывода.
Um + Akk. Здесь einen Einwand.`,
      },
      {
        language: 'de',
        front: 'etwas voraussetzen',
        back: `предполагать, требовать

Das Argument setzt einen gemeinsamen Begriff der Gerechtigkeit voraus.
Довод предполагает общее понимание справедливости.
Voraussetzen + Akk. Здесь einen Begriff.`,
      },
      {
        language: 'de',
        front: 'jemandem / einer Sache etwas zuschreiben',
        back: `приписывать, приписывать что-либо кому-либо или чему-либо

Die Studie schreibt dem Begriff eine normative Funktion zu.
В исследовании этому понятию приписывается нормативная функция.
Dem Begriff в Dat., eine Funktion в Akk.`,
      },
      {
        language: 'de',
        front: 'zugunsten einer Lesart',
        back: `в пользу одного прочтения, в пользу одной трактовки

Die Herausgeberin entscheidet sich zugunsten dieser Lesart.
Редактор делает выбор в пользу этой трактовки.
Zugunsten + Gen. Здесь dieser Lesart.`,
      },
      {
        language: 'de',
        front: 'angesichts eines Einwands',
        back: `ввиду возражения, с учётом возражения

Angesichts dieses Einwands präzisiert die Autorin ihre These.
С учётом этого возражения автор уточняет свой тезис.
Angesichts + Gen. Здесь dieses Einwands.`,
      },
      {
        language: 'de',
        front: 'sich aus etwas ergeben',
        back: `следовать из, вытекать из

Aus dem Vergleich ergibt sich ein neues Problem.
Из сравнения вытекает новая проблема.
Aus + Dat. Здесь dem Vergleich.`,
      },
    ],
  },
];
