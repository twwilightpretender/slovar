(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const books = JSON.parse(byId('data').textContent);
  const languages = [...byId('languages').querySelectorAll('button')];
  const story = byId('story');
  const termButtons = () => [...story.querySelectorAll('button')];
  const articles = books.map(() => ({known: new Set(), index: 0}));
  let selected = 0;
  let petTimer;
  const pet = byId('cat');
  const petHint = byId('petHint').querySelector('span');
  pet.onclick = () => {
    const room = pet.parentElement;
    room.dataset.pet = room.dataset.pet === 'lean' ? 'flick' : 'lean';
    petHint.textContent = room.dataset.pet === 'lean' ? 'М-р-р-р…' : 'Мур!';
    clearTimeout(petTimer);
    petTimer = setTimeout(() => {
      delete room.dataset.pet;
      petHint.textContent = 'Кота можно погладить';
    }, 2400);
  };

  function showCard(move = false) {
    const {index, known} = articles[selected];
    const {cards, language} = books[selected];
    const complete = index === -1;
    const card = cards[index];
    const front = byId('front');
    const quote = byId('quote');
    const meaning = byId('meaning');
    const flip = byId('flip');
    byId('grade').hidden = true;
    byId('counter').textContent = 'Знаю ' + known.size + ' из ' + cards.length;
    byId('progress').replaceChildren(...cards.map((_, i) => {
      const dash = document.createElement('i');
      dash.className = known.has(i) ? 'known' : i === index ? 'current' : '';
      return dash;
    }));
    front.lang = quote.lang = complete ? 'ru' : language;
    front.textContent = complete ? 'Готово!' : card.word;
    quote.textContent = complete ? 'Вы повторили все десять выражений. Попробуйте перечитать текст без перевода.' : card.quotation;
    meaning.hidden = true;
    meaning.textContent = complete ? '' : card.gloss;
    flip.textContent = complete ? 'Другой язык →' : 'Показать перевод';
    flip.hidden = false;
    termButtons().forEach((term, i) => {
      term.setAttribute('aria-pressed', String(i === index));
      term.classList.toggle('known', known.has(i));
    });
    if (move) {
      flip.focus({preventScroll: true});
      const box = byId('card').getBoundingClientRect();
      if (box.bottom > innerHeight || box.top < 0) byId('card').scrollIntoView({block:'center'});
    }
  }

  function choose(bookIndex) {
    selected = bookIndex;
    const {language, title, level, theme, translation, question, answer, pieces, cards} = books[selected];
    languages.forEach((btn, i) => btn.setAttribute('aria-pressed', String(i === selected)));
    byId('meta').textContent = theme + '  ·  ' + level + '  ·  10 слов';
    byId('title').textContent = title;
    byId('title').lang = story.lang = language;
    byId('ru').querySelector('p').textContent = translation;
    byId('quiz').querySelector('p').textContent = question;
    byId('quiz').querySelector(':scope > details > p').textContent = answer;
    byId('text').querySelectorAll('details').forEach(el => {el.open = false;});
    story.replaceChildren();
    cards.forEach((c, i) => {
      const term = document.createElement('button');
      term.setAttribute('aria-controls', 'card');
      term.textContent = c.word;
      term.onclick = () => {
        articles[selected].index = i;
        showCard(true);
      };
      story.append(pieces[i], term);
    });
    story.append(pieces.at(-1));
    showCard();
  }

  function grade(remembered) {
    const {known, index} = articles[selected];
    if (index < 0 || byId('grade').hidden) return;
    if (remembered) known.add(index);
    else known.delete(index);
    const count = books[selected].cards.length;
    let next = -1;
    for (let step = 1; step <= count; step++) {
      const candidate = (index + step) % count;
      if (!known.has(candidate)) { next = candidate; break; }
    }
    articles[selected].index = next;
    showCard(true);
  }

  byId('flip').onclick = () => {
    if (articles[selected].index === -1) {
      choose((selected + 1) % books.length);
      languages[selected].focus({preventScroll:true});
      byId('demo').scrollIntoView();
      return;
    }
    byId('meaning').hidden = false;
    byId('flip').hidden = true;
    byId('grade').hidden = false;
    byId('again').focus({preventScroll:true});
    const box = byId('card').getBoundingClientRect();
    if (box.bottom > innerHeight) byId('grade').scrollIntoView({block:'nearest'});
  };
  byId('known').onclick = () => grade(true);
  byId('again').onclick = () => grade(false);
  byId('reset').onclick = () => {
    articles[selected] = {known:new Set(),index:0};
    choose(selected);
    languages[selected].focus({preventScroll:true});
    byId('demo').scrollIntoView();
  };
  languages.forEach((button, i) => { button.onclick = () => choose(i); });
  choose(selected);
  ['cat', 'petHint', 'languages', 'lesson'].forEach(id => { byId(id).hidden = false; });
})();
