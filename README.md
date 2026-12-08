# Словарь

Веб-приложение для чтения словарей: быстрый поиск без диакритики, исправление опечаток, формы слов («etes» → «être»), поиск по тексту статей и группы словарей. Работает целиком в браузере и устанавливается как приложение.

**Открыть:** https://twwilightpretender.github.io/slovar/  
**Как пользоваться:** https://twwilightpretender.github.io/slovar/help.html

## Главное

- **Словарей на сайте нет.** Страница хранит только код. Словари вы подключаете сами: папкой на компьютере или ссылкой на облачную папку (Яндекс.Диск, Google Диск). При подключении из облака файлы один раз скачиваются в память вашего браузера, дальше всё работает локально и без интернета.
- **Ничего не отправляется на сервер.** Поиск и чтение статей идут на вашем устройстве. Нет учётных записей, аналитики и серверной части.
- **Форматы:** MDict (`.mdx` + `.mdd`, в том числе с шифрованием индекса), DSL (`.dsl`, `.dsl.dz`, ресурсы в `.dsl.files.zip`), StarDict (`.ifo`/`.idx`/`.dict`, `.syn`), Slob, Babylon GLS. BGL пока не читается (переведите в DSL).
- **Быстро:** индекс строится один раз и кэшируется; запуск с 5–6 млн заголовков занимает около 2 секунд.

## Браузеры

| Браузер | Папка на компьютере | Облако |
|---|---|---|
| Chrome, Edge (компьютер) | да, папка запоминается | да |
| Chrome на Android | выбор папки недоступен | да (должно работать, не проверено) |
| iPhone (Safari и любой браузер на iOS) | выбор папки недоступен | да, через запасную запись в воркере (проверено имитацией, на устройстве не проверено) |
| Firefox, Safari на компьютере | перетаскивание папки на страницу | Safari да, Firefox вероятно |

## Разработка

Нужен Node.js 20+.

```bash
npm install
npm run dev        # http://127.0.0.1:8742
npm run build      # сборка в dist/
npm run typecheck
```

Сборка и публикация на GitHub Pages идут автоматически: каждый `git push` в `main` запускает `.github/workflows/deploy.yml`. Ссылки на облачные папки со словарями в репозиторий не кладём: по ним можно скачать словари.

### Устройство

```
src/
  main.ts            интерфейс, поиск, облако, настройки
  worker/            движок поиска в Web Worker (индекс, кэш в IndexedDB)
  readers/           читалки форматов (mdx, dsl, stardict, slob, gls)
  storage/           выбор папки и облако (Яндекс.Диск, Google Диск)
  ui/                карточки статей (Shadow DOM), группы, ресурсы статей
  core/              нормализация ключей, протокол воркера
public/              значки, манифест и service worker (PWA), страница справки
```

Облако: публичная ссылка → список файлов через API → скачивание в OPFS (с докачкой и повторами) → чтение как обычная папка. Для Google Диска нужен ключ API, указанный в `src/storage/cloud.ts` или введённый пользователем в окне подключения.

Если меняется нормализация ключей (`src/core/normalize.ts`), увеличьте `MERGED_VERSION` в `src/worker/engine.worker.ts`, чтобы пересобрался общий индекс. Если меняется формат кэша читалок, увеличьте `VERSION` там же.

### Синонимы и чтение

В разделе **Fr → Синонимы** доступны группы myThes 2.3 и сравнение списков для двух или трёх слов. Для старого французского пакета нажмите «Обновить французский пакет». Источник и лицензия указаны в панели Fr. [Закреплённая версия LibreOffice](https://github.com/LibreOffice/dictionaries/tree/79195b017e6d70151337856c59e7d13d311d6630/fr_FR)

Кнопка **Чтение** открывает локальный текст. Вставьте его или откройте TXT в UTF-8/UTF-16, EPUB без DRM или PDF с текстовым слоем. Щелчок по слову открывает статью, а для французских словоформ без точного совпадения можно выбрать начальную форму. Текст и позиция сохраняются в браузере. Для отдельной копии используйте «Скачать TXT».

Для пересборки myThes передайте папку с `thes_fr.dat` и `README_thes_fr.txt` в `python tools/fr_data.py <папка>`. Проверка пакета запускается командой `python tools/check-fr.py`.

### Локальные тезаурусы

В настройках «Словари → Назначение словарей и тезаурусов» каждому уже подключённому источнику можно назначить роль «Словарь», «Тезаурус» или «Словарь и тезаурус». Роль хранится по стабильному идентификатору файла в браузере. Источники с ролью «Тезаурус» исключаются из обычного поиска, а включённые тезаурусы показывают собственные статьи в разделе Fr → Синонимы → Мои тезаурусы. В текущей версии отображается извлекаемый текст статьи, без автоматического объединения её содержания со списками myThes или интерпретации смысловых оттенков. Сами файлы остаются в подключённой папке; пользователь должен обладать правом их использования. Для новых форматов и источников нужны отдельные проверенные адаптеры.

Для папки с именем `Thesauri` внутри выбранной библиотеки роль по умолчанию — «Тезаурус»; явное назначение в настройках имеет приоритет. Адаптеры представления для Larousse Synonymes (MDX), Larousse Multidico (StarDict), Larousse Synonymes et contraires 2004 (DSL) и Thésaurus Larousse Péchoin (DSL) используют только разметку прочитанной локальной статьи. Выделяются значения, грамматические пометы, явные списки синонимов и антонимов, тематические рубрики; исходный извлечённый текст доступен отдельно. Тематический тезаурус сейчас ищется по заголовкам, не по всем словам внутри статей. Неизвестные форматы разметки остаются текстом. Опциональный тест реальных локальных файлов: задайте SLOVAR_LOCAL_THESAURI как путь к папке Thesauri и выполните node tools/fr-browser-check.js. Локальные материалы и снимки реальных статей не входят в репозиторий.

### Немецкий языковой профиль (De)

Отдельный загружаемый офлайн-пакет (3,7 МБ) не зависит от французского. 102 366 записей лемма/POS/род/источник, 961 499 неповторяющихся записей форма+признаки (не число уникальных написаний). UniMorph: существительные, прилагательные, простые формы глаголов; MucLex: дополнительные существительные с однозначным родом и читаемыми формами, отсутствующие в UniMorph; проверенные по немецкому Wiktionary парадигмы sein и трёх распространённых омонимов Band. Исходники и лицензии: public/de/NOTICE.txt; воспроизводимая сборка: python -B tools/build-de.py <папка с закреплёнными deu.tsv и MucLex.xml>. Проверка: python -B tools/check-de.py, затем npm.cmd run build и $env:SLOVAR_DE_ONLY='1'; node tools/fr-browser-check.js.

De: анализ словоформ с сохранением регистра, неоднозначности и маркировкой совпадений без учёта регистра; имена существительные с родом и таблицами четырёх падежей/двух чисел; прилагательные с исходными формами и степенями сравнения; глаголы с Präsens, Präteritum, Konjunktiv I/II, Imperativ и Partizipien, включая зафиксированные раздельные формы (steht auf). Артикли в таблице добавляются по общему правилу на основе рода и числа. Несовпадающие или отсутствующие формы не угадываются, возможны ошибки и пропуски источников; варианты одного рода могут относиться к разным значениям. Не поддерживаются разбор произвольного предложения, автоматическая декомпозиция сложных слов, полный класс артиклей/местоимений, составные времена и систематические слабые/смешанные парадигмы прилагательных. В читалке можно выбрать немецкий язык (Fr и De взаимоисключающие), начальные формы предлагаются при отсутствии точной статьи. Все данные остаются локально после скачивания пакета, исходные пользовательские словари не изменяются.

### Расширенная грамматика De и Fr (декабрь 2026)

De: простые формы + Futur I, Perfekt, Plusquamperfekt, Futur II, Konjunktiv I Perfekt и Konjunktiv II Vergangenheit. Вспомогательный глагол и причастие связываются по одной таблице Wiktionary (6 018 лемм / 6 513 пар с ID ревизий), при отсутствии — ограниченные справочные случаи и осторожные наблюдения haben в UD. Не генерируются пассив, Ersatzinfinitiv с зависимым глаголом и произвольный порядок слов. Разбор коротких составных форм с опциональным подлежащим работает через те же рассчитанные парадигмы. 6 017/6 662 глагольных записей имеют хотя бы одну личную форму Perfekt, 6 660 — Futur I. Склонение прилагательных: сильный, слабый, смешанный типы выводятся только для основы, совпадающей со всеми 16 сильными формами UniMorph (4 838/4 868 записей). Основные личные/возвратные местоимения, определённый/неопределённый/отрицательный и притяжательные артикли. Управление: авторские справочные схемы для частых глаголов и 7 204 наблюдаемых конструкции для 1 827 лемм из размеченного UD German GSD; не полные валентностные рамки, возможны обстоятельства и ошибки разметки, тексты корпуса не копируются. Составные слова, более широкий набор местоимений, немецкая синонимия и полноценная лексическая валентность остаются отдельными задачами.

Fr: 348 дополнительных ссылок на обычные парадигмы Wiktionnaire с avoir (строгий фильтр шаблона), 598 корпусных сведений о наличии avoir. 10 172/14 762 записей с хотя бы одной личной составной формой; не полная парадигма для каждого глагола. Старые офлайн-пакеты продолжают работать, для нового функционала обновить Fr и De. Источники и лицензии — public/de/NOTICE.txt и public/fr/Wiktionary-aux-NOTICE.txt. Тесты: python -B tools/check-fr.py; python -B tools/check-de.py; node tools/fr-coverage.js; node tools/de-grammar-check.js; npm.cmd run build; node tools/fr-browser-check.js; $env:SLOVAR_DE_ONLY='1'; node tools/fr-browser-check.js; для библиотеки и тематического поиска SLOVAR_READING_DEPTH_ONLY=1 (без SLOVAR_DE_ONLY).

### Рабочее пространство чтения и совместимость пакетов

В режиме чтения список словарей убирается в выезжающую слева панель (кнопка меню у заголовка текста и у поиска), в обычном режиме остаётся закреплённым. Разделитель текста и словарной статьи перетаскивается мышью, стрелки изменяют ширину на 2%, Home и двойной щелчок возвращают 45%. Ширина сохраняется в прежних reader-preferences-v1; мобильный режим по-прежнему переключает текст и статью. В лингвистической панели появились переключатели Fr / De; основной поиск и быстрые кнопки не менялись.

Французский пакет: клиент проверяет имена и SHA-256 всех записей манифеста и наличие обязательных частей, но загружает только поддерживаемые модули. Незнакомые корректные имена не мешают чтению уже установленного пакета и обновлению известных частей. Небезопасные имена, неверные хеши или отсутствующие обязательные части по-прежнему отклоняются. Старый клиент до этого исправления нужно сначала обновить перезагрузкой страницы; удалять данные сайта не нужно. Проверки: основной fr-browser-check.js, SLOVAR_READING_DEPTH_ONLY=1 и SLOVAR_DE_ONLY=1.

### Немецкая лексика, библиотека и сопоставление понятий

Немецкий пакет расширен открытым OpenThesaurus (48 613 исходных групп, 202 241 записи в группах; пометы сохранены, ассоциации не выдаются за абсолютную синонимию; антонимы отдельно не размечены) и корпусом UD German GSD r2.18 (106 902 направленных синтаксических связей для 21 972 ключей лемма/POS). Сочетаемость показывает счётчики наблюдений; единичные связи свёрнуты, частота в корпусе не доказывает устойчивость. Предлагается до шести гипотез разложения сложного существительного на 2–3 известные именные леммы с соединительными элементами. Это не полный морфологический разбор. Vorgangspassiv: совпавшие с UniMorph причастия с минимум двумя корпусными наблюдениями werden-пассива с подлежащим; Präsens, Präteritum, Perfekt, Plusquamperfekt, Futur I, разбор коротких форм. Не генерируются безличный/состоянийный пассив или все значения глагола. Новые данные требуют обновления De. Источники и лицензии в public/de/NOTICE.txt; сборщик tools/build-de-lexicon.py и tools/check-de-lexicon.py. Dornseiff: распознавание имени локального DSL/MDX, назначение роли тезауруса и ограниченный обратный поиск (первые 1500 заголовков, максимум 4 млн знаков, файл до 16 МиБ). Проверен синтетический DSL, не реальная конверсия Dornseiff; специальная разметка ещё не проверена.

Единая полоса навигации отделена от строки поиска: Словари, Чтение, Fr/De, Сравнение, Библиотека. В читалке и лингвистической панели доступны переходы к тем же режимам. Библиотека фильтрует установленные источники по названию, пути, языкам, типу, состоянию и избранному; классификация эвристическая, переопределяется пользователем и сохраняется по ID. Именованные коллекции — снимки списка отфильтрованных источников; они не меняют файлы, старые группы или состояние включения. Поиск в коллекции использует существующую маску включённых словарей. Дубли и скрытые источники доступны через прежний менеджер. Сравнение: 2–4 произвольных понятия (DE/FR/EN/RU), точные статьи из включённых словарей соответствующего исходного языка, независимо от текущей поисковой группы; оригинальный извлечённый текст и названия источников, без автоматически придуманных определений или эквивалентности. Пакеты, коллекции и настройки остаются локальными. Синтетические проверки: SLOVAR_WORKSPACE_ONLY=1 node tools/fr-browser-check.js, плюс прежние SLOVAR_DE_ONLY, SLOVAR_READING_DEPTH_ONLY и основной тест. Расширенный импорт EPUB/PDF не входит в этот релиз.


### Dornseiff 2020 — тематический указатель DSL 2.0

Подключите собственный локальный DSL-файл. Имя Dornseiff распознаётся независимо от папки, роль «Тезаурус» назначается по умолчанию (явное назначение имеет приоритет). В De → Синонимы → «Упоминания в тематических тезаурусах» специальный адаптер использует точные заголовки указателя и проверяет соответствие ссылочных алиасов нумерованным тематическим статьям. Регистр точного заголовка приоритетен. Возвращаются все подтверждённые ссылки без прежнего ограничения в 8 результатов и 1500 просматриваемых заголовков. Статьи сохраняют исходную последовательность групп; члены групп и ссылки на связанные темы кликабельны, исходный текст доступен отдельно. Это тематические отношения, не утверждение о полной синонимии. Для иных конверсий, не содержащих нумерованных статей и алиасов, действует прежний ограниченный поиск по тексту. Нет отдельного дерева всех рубрик или автоматического сопоставления с Péchoin.

Проверки: SLOVAR_DORNSEIFF_ONLY=1 node tools/fr-browser-check.js (синтетический DSL); с SLOVAR_DORNSEIFF дополнительно укажите папку локальных тезаурусов для проверки собственного экземпляра DSL 2.0. Сами словари, их статьи и реальные скриншоты в репозиторий не входят.

### Исследовательские заметки в читалке

Выделите фрагмент в режиме чтения: «Найти выделение» выполняет точный словарный поиск всей фразы, «Сохранить цитату» сохраняет выделение с необязательным комментарием. В библиотеке текста можно указать автора и библиографический источник; эти сведения записываются вместе с новой цитатой. «Заметки» открывает цитаты текущего текста или всей книги, позволяет менять комментарии, удалять запись и переходить к исходному месту. Подсветка использует CSS Custom Highlight API (в браузерах без него остаются список и переходы). После редактирования проверяются исходные смещения, цитата и ближайший контекст; несовпадающая привязка отмечается, цитата не удаляется. «Markdown» экспортирует все заметки, включая цитаты из удалённых текстов, с сохранённым на момент создания источником. Заметки хранятся в отдельной IndexedDB `slovar-reader-research-v1`; удаление данных сайта удалит и их. Исходные тексты пока остаются в старом localStorage; миграция больших книг, импорт EPUB/PDF, поиск по всем заметкам и обратный импорт экспорта в этот этап не входят. Для проверки: `SLOVAR_RESEARCH_ONLY=1 node tools/fr-browser-check.js` (в macOS задайте SLOVAR_BROWSER на исполняемый файл Chromium).

### Компактная читалка для телефона

При ширине экрана до 700 px, а также на низких экранах до 1030 px, читалка показывает документ, переключение чтения/редактирования и основные действия в компактных панелях. Остальные настройки и операции с файлами доступны через «⋯». Заметки открываются поверх текста; в панели есть экспорт Markdown и переход к месту цитирования. При расширении окна исходные элементы управления возвращаются в настольное расположение. Хранилища и форматы данных не меняются.

Проверка сенсорного интерфейса и отсутствия переполнения: `SLOVAR_MOBILE_READER_ONLY=1 node tools/fr-browser-check.js`. Эмуляция Chromium: 320×568, 360×640, 390×844, 430×932 и 844×390.

## Читалка 3.0: книги (EPUB / PDF)

Локальный импорт EPUB 2/3 (OPF spine, NCX/nav, метаданные, ограниченный ZIP с CRC и безопасной обработкой XHTML; без исполнения HTML/JS). Импорт PDF через закреплённую версию PDF.js; worker, CMap, стандартные шрифты, WASM, ICC и лицензии включены в офлайн-оболочку. PDF сохраняет физический номер страницы и доступную метку страницы. Пустые страницы не выдаются за текст; полностью нетекстовые PDF открываются в режиме оригинала. Не поддерживаются DRM, OCR, оригинальная вёрстка EPUB и сквозное сопоставление оригинала с переводом.

Текст книг хранится отдельными неизменяемыми разделами в IndexedDB `slovar-reader-books-v1`; прежние TXT и исследовательские заметки не мигрируют. Каталог остаётся совместимым с `reader-library-v1`, позиции и закладки локальны. Главы/страницы, поиск до 200 совпадений, закладки, продолжение книги, общий список цитат и переход между разделами. Библиографические поля редактируются для всей книги; новые цитаты сохраняют снимок метаданных и точный локатор. Markdown включает страницы и главы, в том числе из удалённых книг. Экспорт TXT — текущий раздел.

Проверки: `SLOVAR_EPUB_ONLY=1`, `SLOVAR_PDF_ONLY=1`, `SLOVAR_READING_DEPTH_ONLY=1`, `SLOVAR_MOBILE_READER_ONLY=1`, `SLOVAR_RESEARCH_ONLY=1` перед `node tools/fr-browser-check.js`. Для проверки собственных файлов локально установите `SLOVAR_REAL_BOOKS` в JSON-массив абсолютных путей; файлы и их содержимое не входят в репозиторий. Тест использует временный профиль браузера.

### Оригинальные PDF-страницы

Оригинальный Blob PDF сохраняется атомарно вместе с разделами книги в прежней базе IndexedDB; отдельная запись `pdf:<bookId>` не требует миграции схемы. Просмотр через локальный PDF.js canvas и TextLayer, один лист за раз, с ограничением разрешения canvas. Щелчок по текстовому слою использует координаты символа для словарного поиска. Границы выделения сопоставляются с точными смещениями неизменяемого текста, а цитаты используют существующее хранилище и идентификаторы. При невозможности сопоставить оригинал доступны текстовые привязки. Ранее импортированный PDF можно подключить к той же книге после сравнения всех разделов и меток страниц и подтверждения издания. Пустые страницы и сканы отображаются без поиска, если отсутствует текстовый слой. Масштаб и прокрутка оригинала сохраняются отдельно; никакие исходные книги не входят в сборку. `SLOVAR_PDF_ONLY=1` проверяет отрисовку, настоящий клик по координате слова, цитаты, подключение старого PDF, масштаб, офлайн и компактную вёрстку.

### Компактная читалка

Единая компактная панель на настольном и мобильном экране: второстепенные настройки в меню ⋯, экспорт Markdown в заметках, действия выделения появляются только при наличии выделения. PDF-режим сохраняется при перелистывании и переходах к цитатам, независимо от кеширования обещания отрисовки. Новые PDF открываются в оригинале; старый выбор сохраняется.

### Локальные названия словарей

Необязательный файл `Slovar names.json` в корне подключаемой папки: `{"version":1,"names":{"French/example.dsl":"Mon dictionnaire"}}`. Ключ — точный относительный путь основного файла, имя — до 80 символов. Сопоставление учитывает Unicode NFC, не меняет идентификаторы, группы и файлы словарей. Ручные переименования имеют приоритет; пустое ручное имя возвращает название из файла или метаданных словаря. Некорректный файл игнорируется, без него приложение работает как раньше. Файл читается локально при подключении папки; личные названия не входят в сборку. Проверка: `SLOVAR_DISPLAY_NAMES_ONLY=1 node tools/fr-browser-check.js`.


### Стабилизация и исследовательский архив

Словарный HTML проходит фильтрацию структуры и атрибутов; CSS вставляется отдельными DOM-узлами, внешние ресурсные URL отбрасываются. Кэш изображений, звука, стилей и шрифтов освобождается при смене источника. При ошибке поискового worker доступна явная повторная загрузка; повреждённые настройки не должны блокировать запуск. ZIP-ресурсы DSL проверяются по границам, фактическому размеру и CRC32 (до 64 МиБ на ресурс, до 128 МиБ каталога). Конкурирующие изменения заметок проверяются транзакционно по ревизии; несохранённый комментарий остаётся черновиком в текущем сеансе.

Импорт и удаление книг используют журнал точных ID и Web Locks; при операции с книгой или архивации закройте другие вкладки словаря. Автоматически удаляются только подтверждённые незавершённые записи, а не все неизвестные записи. Меню читалки ⋯ → «Личный исследовательский архив» выгружает версионированный файл .slovar-archive с каталогом, TXT, разделами книг, оригиналами PDF, заметками (включая удалённые книги), закладками, позициями и настройками чтения. Файл не шифруется; словари, кэши и облачные ключи не включены. Лимит v1 — 1 ГиБ. Доступна структурная проверка файла, но восстановление данных ещё не реализовано. Не удаляйте локальные данные в расчёте на обратный импорт.

Новая офлайн-оболочка ожидает закрытия предыдущих вкладок; при готовом обновлении настройки показывают уведомление. Принудительной перезагрузки нет. Проверки: SLOVAR_STABILIZATION_ONLY=1, SLOVAR_PWA_ONLY=1 (tools/fr-browser-check.js), tools/zip-resource-check.js, tools/reader-archive-check.mjs и tools/reader-archive-browser-check.mjs.


### Библиотека словарей: просмотр и управление

Карточки библиотеки упорядочены по отображаемому названию. Название можно изменить непосредственно в карточке или вернуть исходное/каталожное; ID и группы не меняются. «Открыть словарь» показывает алфавитный список его заголовков (80 на страницу, фильтр по началу заголовка), работает и для отключённого источника, и для тезауруса. Выбор заголовка открывает именно исходную запись, не меняя фильтры глобального поиска. Алфавитный порядок строится в worker, с ограниченным кэшем. Тип издания (включая словари синонимов и тематические тезаурусы) отделён от назначения в лингвистическом профиле. Двунаправленные источники можно отметить явно. Ручные метаданные и назначения сохранены; кнопки «Авто» позволяют вернуть соответствующие автоматические значения.

«Удалить файлы…» доступно только для текущей локальной папки, выбранной через диалог браузера с File System Access API. Удаление необратимо в приложении: предварительный список точных путей, ввод слова УДАЛИТЬ, запрос права записи. Удаляются основной файл и подтверждённые уникальные компоненты MDX/StarDict/DSL; общие ресурсы, неоднозначные компоненты и папки остаются. Перед удалением проверяются доступность, идентичность и метаданные файлов, при ошибке сообщается, какие файлы успели удалиться. Папка перечитывается после изменения. Операция не атомарна для нескольких файлов; параллельные внешние изменения файловой системы следует исключить. Для перетаскивания, запасного выбора и облачной ссылки удаление исходных файлов недоступно. Удаление локальной синхронизируемой папки может отразиться в облаке. Внешние каталоги HTML/CSV/JSON не переписываются автоматически.

Проверки: SLOVAR_LIBRARY_STUDIO_ONLY=1 node tools/fr-browser-check.js, node tools/library-safety-check.mjs (опционально SLOVAR_CATALOG и SLOVAR_CATALOG_REPORT для локального каталога).


### Главная и визуальное оформление

Кнопка с домиком и логотип возвращают к главной странице: сохранённые тексты и последние разделы книг, избранные словари с прямым переходом к их оглавлению, недавние запросы. Читалка доступна и без подключённой папки. Компактные языковые метки в боковой панели учитывают ручные метаданные и двунаправленность. Общие иконки и визуальные правила используют существующие темы; оформление импортированных статей сохранено. Список недавно открытых документов — локальная вспомогательная настройка, не самостоятельная копия книг. Тест: SLOVAR_VISUAL_POLISH_ONLY=1 node tools/fr-browser-check.js.


### Английский профиль и общая архитектура языков

En → «Подключить пакет» (около 3,7 МБ, скачивается отдельно) → введите слово или словоформу. Морфологический разбор без контекста, леммы и части речи, основные формы глаголов, число существительных, степени сравнения, формы местоимений, артикли и модальные глаголы. Например: understood → understand; were → be; children → child; better → good / well. Источник указан для каждой формы. Варианты из AGID сохраняют исходные пометки; они не являются автоматически присвоенными британскими/американскими метками. Пакет не придумывает неизвестные формы и не утверждает, что пустая ячейка невозможна. Редкие и ошибочные строки в исходных данных могут оставаться. «В словарях» открывает обычную выдачу; «Синонимы» использует подключённые локальные тезаурусы, отдельного английского корпуса синонимов пока нет.

Данные: AGID (Kevin Atkinson, 2016.01.19) и UniMorph English (CC BY-SA 3.0), плюс явно отмеченные авторские стандартные парадигмы. 420 734 записи «лемма + часть речи», 670 609 строк форм (не число уникальных лемм или слов). Полные исходные лицензии, фиксированные ревизии и SHA-256 в public/en/NOTICE.txt и AGID-README.txt; доступны также в панели офлайн. Сборка воспроизводится командой python tools/build-en.py PATH_TO_SOURCE_DIRECTORY. Источники eng, infl.txt, README скачиваются из зафиксированных в NOTICE ревизий.

Общий реестр языков и адаптеры пакетов/worker в src/linguistics/languages.ts, language-modules.ts, language.worker.ts и client.ts. Новый независимый проверяемый пакет парадигм использует paradigm-package.ts; существующие форматы французского и немецкого сохранены. Языковые данные не входят в базовый офлайн shell; активный релиз переключается после проверки SHA-256, загрузки всех частей и уведомлений. В читалке язык выбирается в ⋯; английский EPUB с соответствующими метаданными определяет его при импорте. Сначала ищется точная форма в словарях, затем предлагаются леммы выбранного языка. Старые состояния чтения и явные настройки книг сохраняются. Архив допускает новый английский флаг. Латинский и древнегреческий профили пока не реализованы.

Проверка: SLOVAR_EN_ONLY=1 node tools/fr-browser-check.js (реальные данные, неоднозначность, парадигмы, проверка обновления, офлайн, интеграция с читалкой, мобильный экран); SLOVAR_ARTICLE_OPENING_ONLY=1 с SLOVAR_ARTICLE_ROOTS проверяет поиск по полной локальной библиотеке вместе с загруженным En.


### Английский лексикон · En

В дополнение к морфологии En доступны «Синонимы», «Семантика», «Сочетаемость», «Управление», «Словообразование» и «Фразы и глаголы». Выберите исходный запрос или одну из подтверждённых лемм. Поиск работает и для многословного заголовка без морфологического разбора. Локальные словари доступны без открытого лексического пакета. Включённые Merriam-Webster New Dictionary of Synonyms и Longman Language Activator отображаются в «Моих тезаурусах»; Longman доступен также в семантике. В «Сочетаемости» и «Управлении» — Oxford Collocations, BBI, Combinatory X5 (Eng-Rus). Адаптеры распознают конкретные конверсии по имени основного файла, сохраняют исходные смысловые/грамматические блоки, примеры и исходный текст; не строят новые синонимические связи из пунктуации. Ручные метаданные и роли сохраняют приоритет. Нестандартные конверсии могут отображаться только как исходный текст. Ссылки Longman вида #filepos пока остаются текстом, а не новым навигационным протоколом. Коммерческие статьи не входят в пакет или репозиторий.

«Подключить лексический пакет» скачивает примерно 8,6 МБ отдельно от морфологии. WordNet 2025: 127 311 поисковых ключей, 107 519 синсетов, 185 129 значений; явные синонимы по синсетам, антонимы, гиперонимы/гипонимы, части и целые, производные формы и другие выбранные связи. 2 851 многословная глагольная лемма, не все являются фразовыми глаголами. Roget: 1 032 исторические рубрики, точные упоминания, номерные перекрёстные ссылки; поиск #490 открывает рубрику 490. Максимум 100 рубрик в выдаче с явным сообщением о числе найденных. UD English EWT 2.18: 97 325 записей связей из 16 622 предложений, частоты зависимостей, до трёх идентификаторов предложений, без исходных предложений. Грамматическое управление показано как наблюдаемые конструкции, не исчерпывающая валентность; частицы compound:prt — отдельный подтверждённый тип. Отдельная база Wiktionary/Kaikki не включена. Словообразование — явные связи WordNet, не автоматический морфемный анализ.

Три части данных читаются лениво в worker, проверяются по SHA-256, ограничения размера до и после распаковки, активный манифест меняется только после проверки всех частей и уведомлений. Уведомления и лицензии читаются офлайн. WordNet CC BY 4.0 с оригинальной лицензией Princeton; UD аннотации CC BY-SA 4.0; историческая электронная редакция Roget с исходными сведениями о распространении. Сборка: python tools/build-en-lex.py PATH_TO_SOURCE_DIRECTORY; контрольные суммы исходников в скрипте, лицензии и атрибуция public/en-lex/NOTICE.txt. Исторический источник не является современным нормативным тезаурусом.

Проверки: SLOVAR_EN_LEX_ONLY=1 node tools/fr-browser-check.js; для реальных локальных изданий задайте SLOVAR_EN_USAGE_ROOT и SLOVAR_EN_THESAURI_ROOT. SLOVAR_ARTICLE_OPENING_ONLY=1 вместе с SLOVAR_ARTICLE_ROOTS и SLOVAR_ARTICLE_LEXICON=1 проверяет все словари с загруженными тремя лексическими частями. Сами локальные статьи и файлы не сохраняются в тестовых артефактах.


### Расширенный английский профиль · грамматика и лексика

В En → «Спряжение» под исходными формами глагола есть раскрываемый грамматический генератор: 16 сочетаний времени/аспекта (12 традиционных present/past/future и четыре conditional), утверждение, отрицание, вопрос, пять строк субъектов (you — общая форма, he/she/it — одна строка), допустимые аналитические пассивные конструкции. Генератор не определяет переходность, не утверждает естественность всех форм и не генерирует отсутствующие основные словоформы; модальные и заведомо дефектные глаголы не обобщаются как обычные. Пассив be, Future/Conditional Continuous Passive и Perfect Continuous Passive не генерируются. Варианты исходных словоформ выбираются отдельно, с предупреждением о необходимости согласовывать их по значению. Основные формы и источники сохраняются.

В «Фонетике», «Словообразовании», «Управлении» и «Academic English» можно независимо подключить расширенный пакет (около 8,3 МБ), не заменяя морфологию или WordNet. CMUdict: 126 052 поисковых ключа, 135 164 транскрипции североамериканского английского, ARPAbet с оригинальными цифрами ударения, приближённая широкая IPA без придуманного слогоделения. MorphyNet: 225 131 направленная словообразовательная запись, исходные POS и аффиксы, интерактивный переход к исходным и производным словам; 157 038 сохранённых записей сегментации, где части точно образуют исходную словоформу. Остальные строки инфлексионного набора исключены (включая отсутствие сегментации и неаддитивные разборы). Это не этимологический анализ и не безошибочная база. VerbNet 3.4: 609 классов/подклассов, 4 580 поисковых ключей, 1 602 собственных модели; прямое членство, отдельно родительские классы, исходные синтаксические роли, ограничения, примеры класса, формальная семантика. Не все модели класса применимы к каждому значению глагола. AKL Магали Пако: 927 элементов в опубликованных списках вместо заявленных 930, исходные формулировки и POS-группы сохранены; не список академической сочетаемости. Уточнение account (for) имеет поисковые алиасы. Отдельная академическая база сочетаний не включена.

Четыре части читаются лениво в worker, проверяются SHA-256 и ограничениями размера; атомарно переключается только активный манифест после проверки всех частей и уведомлений. Полные исходные лицензии и атрибуция public/en-plus/NOTICE.txt, доступно офлайн. Сборка python tools/build-en-plus.py PATH_TO_SOURCE_DIRECTORY; исходные хеши зафиксированы. Пакеты En и En-lex не изменены. Тест SLOVAR_EN_PLUS_ONLY=1 node tools/fr-browser-check.js; SLOVAR_ARTICLE_PLUS=1 вместе с SLOVAR_ARTICLE_LEXICON=1 и SLOVAR_ARTICLE_OPENING_ONLY=1 проверяет все лексические массивы одновременно с полной локальной библиотекой.

## Performance regression and large-library benchmark

The following checks are opt-in and use isolated temporary browser profiles. The
large-library benchmark reads only the explicitly supplied local directory; it
does not upload dictionary files or modify their contents. Logs stay local.

PowerShell (after `npm run build`):

```powershell
node tools/mdx-performance-check.js
$env:SLOVAR_PERF_CACHE_ONLY='1'
node tools/fr-browser-check.js
Remove-Item Env:SLOVAR_PERF_CACHE_ONLY
$env:SLOVAR_PERF_ROOT='C:\path\to\Dictionaries'
$env:SLOVAR_PERF_MIN_READY='1' # replace with expected supported source count
node tools/fr-browser-check.js
Remove-Item Env:SLOVAR_PERF_ROOT,Env:SLOVAR_PERF_MIN_READY
```

The cache test exercises multi-chunk persistence, legacy single-record restore,
incomplete cache recovery, atomic rollback, duplicate fuzzy matches with masks
and redirect cache invalidation. The MDX fixture tests key block ordering and
shared in-flight record/resource reads, including retry on failure. The real
library benchmark reports cold and warm load times, cache counts, exact,
prefix and fuzzy worker-call timings, article retrieval, and local errors.
Its worker-call timings exclude rendering; browser-process memory requires
external measurement. Compare repeated runs on the same hardware, library,
browser and query mix before making performance claims.

### Extended local performance checks

```powershell
node tools/extended-unit-check.js
node tools/dictzip-performance-check.js
$env:SLOVAR_PERF_CACHE_ONLY='1'
node tools/fr-browser-check.js
Remove-Item Env:SLOVAR_PERF_CACHE_ONLY
$env:SLOVAR_EXT_ROOT='C:\path\to\Dictionaries'
$env:SLOVAR_EXT_MIN_READY='1' # replace with expected supported source count
node tools/fr-browser-check.js
Remove-Item Env:SLOVAR_EXT_ROOT,Env:SLOVAR_EXT_MIN_READY
```

The extended benchmark scans one large source per supported test format
(MDX, StarDict, DSL and GLS) for a fixed query up to the normal result cap,
measures cancellation of another query, copies only the files associated with
recognized sources into an isolated temporary OPFS origin, measures enumeration
three times and reopens the library through the dictionary worker. It needs
free disk space for the local copy and caches; no external cloud or network
is used. The copy duration is not a measure of the cloud download feature.
The test removes its temporary browser profile on exit.

StarDict now fingerprints the contents of IFO, selected IDX and selected SYN
files (including supported compressed variants) in bounded chunks and includes
dictionary body metadata. Existing StarDict caches are rebuilt once after
upgrade; other per-source caches remain compatible. The combined index may
be rebuilt once as well. If a trustworthy fingerprint cannot be computed,
the source opens without relying on or writing its cached index.

MDD loads volumes in order, stopping at an exact full-path hit; basename
fallback still checks every volume for higher-priority exact matches.
Full-text scans avoid per-entry object allocations for article ordering and
unnecessary compressed DictZip reads. See the unit fixtures for equality of
order/duplicate representatives, exact resource priority, cached byte reads,
and same-size/same-mtime StarDict index replacement.


## Smart Librarian

Open **Библиотека → Умный библиотекарь** or **Настройки → Умный библиотекарь**.
Preview source labels, inferred source and target languages, dictionary types,
and possible duplicates before applying. The librarian works offline with source
metadata and relative file paths, not an external AI service. It never writes,
moves, renames, or deletes dictionary files. Existing local manifest labels
and manually entered labels and metadata take precedence.

Generated language collections are separate from user collections and sidebar
groups, and include both directions for known bidirectional dictionaries.
Academic mode ranks definition, historical, etymological, philosophical,
usage, synonym, thesaurus, translation and unknown sources in that order,
alphabetically within types. It is an opt-in view over the saved layout, not
a rewrite of manual ordering. Custom sidebar groups and frequency ranking
retain priority. Dragging a dictionary disables academic mode; it can also
be switched off in the librarian. Reapply to refresh generated collections.
Uncertain metadata is flagged for review in the preview; refine it in the
existing library controls. Duplicate groups are hypotheses, never deletions.
One-step undo restores the prior librarian snapshot without changing manual
preferences. Export writes a downloadable v1 name manifest, not a local
library file.

```powershell
$env:SLOVAR_SMART_ONLY='1'
node tools/fr-browser-check.js
Remove-Item Env:SLOVAR_SMART_ONLY
```

The opt-in local regression `SLOVAR_SMART_ROOT` tests the reference 90-source
library with its complete v1 display-name manifest in an isolated browser.
No dictionary content or private catalog is checked into the repository.

## Tableaux du Grand Robert

The French profile includes an independent **Tableaux** section. In the
supported GrandRobert.mdx conversion, explicit printed table references
become links to a reconstructed reverse index. The index is built lazily
inside the dictionary worker from the local source, shared within the
current library session, and discarded when the library changes.
It does not contain the original publisher's tables; words are deduplicated
and sorted alphabetically, and only explicit recognized references count.
The UI supports title and word searches, accent-insensitive filtering,
pagination, exact-source article navigation and return to the same group.
No dictionary content or generated word lists are distributed with the app.

Run the optional real-source browser regression with
`SLOVAR_ROBERT_FOLDER` pointing to the local Grand Robert MDX folder,
then `node tools/fr-browser-check.js`. It verifies the reference conversion
(83,373 records, 48 titles, 423 Arabic-origin and 210 science headings).

## Lexicographic Renaissance: BBI and Longman

BBI: known entry and z wrappers are converted before sanitization. The original
Verb Patterns and Abbreviations entries are accessible in the same source.
Leading grammar codes link to locally indexed references and verb-pattern
definitions. The reverse index counts records, not unique verbs. Longman
Activator: filepos anchors are resolved in the same edition, with a reverse
reference list. Ambiguous targets are not silently chosen. Both indexes are
lazy, session-local and invalidated on library replacement.

Optional real-source tests: set BBI and LONGMAN to the respective MDX folders,
run node tools/renaissance-index-check.js, then set SLOVAR_RENAISSANCE=1 and
run node tools/fr-browser-check.js. No commercial content is bundled.

### Rey and dictionary legends

In the inspected Alain Rey DSL, Histoire des mots opens the original reference
sections, searchable text rows and reverse indexes of explicit origin markers
and arrow-only family redirects. The origin index is conservative (recognized
heading patterns only); a family list is not a complete derivation graph.
The original Chronologie is a correspondence of dictionary dates and texts,
not an exhaustive first-attestation timeline. Each row remains source-derived.

DSL abbreviation files named <stem>_abrv.dsl or .dsl.dz are associated with
their exact main source, not loaded as search dictionaries. The article
toolbar and marked abbreviations open the local legend; literal spelling
takes priority in lookup. No expansion is invented for an unmatched label.
Optional real-source tests: SLOVAR_ROOT for rey-legends-index-check.js,
REY and LATIN folders and SLOVAR_REY_LEGENDS=1 for fr-browser-check.js.

### Lexicographic Renaissance (8 December 2026)

Source-specific adapters operate only on inspected local editions; all reverse indexes are built locally and are invalidated when the library changes. No dictionary articles or audio are shipped with the application.

- BBI: restored entry wrappers, original grammar/abbreviation appendices and reverse index of explicit construction codes. Longman Activator: original filepos anchors and reverse references. Alain Rey: searchable original reference apparatus, explicitly marked origins and arrow references to families (not an exhaustive semantic classification). DSL: source-specific abbreviation legends.
- DWDS Wortprofil: compare up to four exact local headwords by attested relation and unmodified logDice/frequency; missing rows are not zeroes. DWDS Artikel: unfold original additional word-formation relations. Oxford Collocations: reverse lookup of explicitly marked segments. Collins: repair the known malformed entry links; unresolved targets remain unresolved.
- TLF: semantic presentation of recognized original headings, numbered citations and original glyph images (click to enlarge; no OCR). OED2: per-article quotation explorer with original date labels, conservative century classification, text search, preceding marked sense context and jump to original quote. Ambiguous dates remain unclassified.
- Local sound: ordinary MP3 as before; bounded mono Ogg Speex with one frame per packet is decoded on demand via @caitun/speex 1.0.0 (WASM), then played as temporary WAV. No bulk conversion. Licenses: public/licenses/caitun-speex-MIT.txt and public/licenses/libspeex-BSD.txt. Other Speex configurations produce an explicit error. Tested offline in Edge with actual Duden and Lingvo recordings; physical mobile devices and every audio file were not tested.

Real-file regression entry points: SLOVAR_RENAISSANCE, SLOVAR_REY_LEGENDS, SLOVAR_CORPUS_LINKS and SLOVAR_FINAL_RENAISSANCE in tools/fr-browser-check.js, plus the corresponding index-check scripts. Set the folder environment variables named in each test to the matching local source. Source files are never modified.
