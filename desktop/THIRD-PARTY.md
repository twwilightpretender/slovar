# Platinum Dict · Материалы и лицензии / Third-party notices

Компоненты поставляются на собственных условиях без гарантий и без заявления об одобрении Platinum их авторами. Сохраняйте приведённые ниже уведомления, лицензии и атрибуцию вместе с файлами. Применимость условий зависит от страны распространения. Каталог перечисляет поставляемые материалы и отдельно отмечает вопросы для проверки перед публикацией. Он не заменяет юридическое заключение.

Components retain their respective licenses and attribution. No endorsement is implied. Preserve the accompanying terms, notices and modification records. Paths below are relative to the desktop application's resources/app/dist directory (Contents/Resources/app/dist on macOS). For the unpacked source tree the corresponding language data live under public/. Exact versions and file digests are in licenses/inventory.json.

## Французские данные / French resources

**Morphalou 3.1 (ATILF / ORTOLANG) и Lefff 3.4 (Benoît Sagot / Inria) используются в этом пакете. Данные и их использование регулируются Lesser General Public License for Linguistic Resources (LGPL-LR).** Лицензии находятся в fr/LICENSE.txt и fr/Lefff-LICENSE.txt. Адаптации в этой поставке остаются под LGPL-LR. Эти ресурсы доступны в машиночитаемом виде в папке fr, в JSON и сжатом gzip JSON, без шифрования. Разрешены изменение комплекта для своего использования и обратная разработка для отладки таких изменений согласно §4. Сохраните доступ к редактируемым данным и подготовительным сценариям при дальнейшей поставке.

This package uses Morphalou 3.1 (ATILF / ORTOLANG) and Lefff 3.4 (Benoît Sagot / Inria). These resources and their use are covered by LGPL-LR. The licenses are in fr/LICENSE.txt and fr/Lefff-LICENSE.txt. See fr/ for the corresponding machine-readable, unencrypted JSON including the local modifications. Files ending in .gz use gzip. Modification for the recipient's own use and reverse engineering for debugging such modifications are permitted under section 4.

- Morphalou 3.1. Indexed forms and entries converted on 2026-12-02. Source https://hdl.handle.net/11403/morphalou/v3.1 and tools/build-fr.py.
- Lefff 3.4 elex. Auxiliary evidence and lexical frames extracted on 2026-12-02. Modification notes are in fr/lefff.json and fr/lefff-frames.gz. See https://almanach.inria.fr/software_and_resources/Alexina-en.html and tools/build-lefff.py.
- Grammalecte 7.7. Olivier R. / Dicollecte, https://grammalecte.net/. Modified lexical data in fr/frames.json and fr/elision.json, supplied as editable JSON under MPL 2.0. See fr/Grammalecte-NOTICE.txt, licenses/MPL-2.0.txt and tools/build-frames.py.
- myThes 2.3. Frédéric Labbé, LGPL 2.1 or later. Converted to JSON groups in fr/synonyms.gz. See fr/myThes-NOTICE.txt, fr/myThes-LGPL-2.1.txt and tools/fr_data.py. Source https://github.com/LibreOffice/dictionaries/tree/79195b017e6d70151337856c59e7d13d311d6630/fr_FR.
- Universal Dependencies French GSD r2.18 and French Wiktionary contributors. Derived dependency counts and verb metadata under CC BY-SA 4.0. Source IDs, revisions and exact preparation notes are in fr/UD-French-GSD-NOTICE.txt and fr/Wiktionary-aux-NOTICE.txt.

## Словари и языковые пакеты / Dictionaries and language data

Platinum-Start-8.zip, when included, is a separate collection. Preserve its directory structure, entries, README files and licenses. The SHA-256 is fixed in the client. A development build can omit this archive and connect it separately.

- Six two-way dictionaries for English, French and German paired with Russian. Wiktionary contributors and Karl Bartel (WikDict), via FreeDict. CC BY-SA 4.0 as declared in the dictionary headers. The archive retains sources.json, CC-BY-SA-4.0.txt, original COPYING files, .ifo headers and START.txt. Keep upstream notices together. Apply the relevant share-alike terms to adaptations.
- English WordNet 3.1. Princeton University. Preserve the WordNet license and disclaimer in Platinum-English/LICENSE.txt and conversion notes in START.txt. Separate from Open English WordNet below.
- XMLittré 1.0. Public-domain text by Émile Littré. Digital edition © François Gannaz, distributed under GPL 2 or later. Original StarDict data, README, COPYING.txt and copyright.txt are in Platinum-French/French/Monolingual/XMLittre. Original release https://deb.debian.org/debian/pool/main/s/stardict-xmlittre/stardict-xmlittre_1.0.orig.tar.gz.
- English morphology. Kevin Atkinson's AGID (including upstream notices for UKACD and WordNet) and UniMorph English, CC BY-SA 3.0 for UniMorph data. Keep en/AGID-README.txt and en/NOTICE.txt.
- English lexical data. Open English WordNet 2025, CC BY 4.0 and Princeton notices. UD English EWT, CC BY-SA 4.0. Peter Mark Roget's historical thesaurus, electronic edition by L. John Old, Project Gutenberg #10681. See en-lex/NOTICE.txt, WORDNET-LICENSE.txt, UD-LICENSE.txt, UD-README.txt and ROGET-NOTICE.txt. Check local public-domain status and Project Gutenberg name and distribution terms before a public or commercial release.
- English extensions. CMU Pronouncing Dictionary, MorphyNet (CC BY-SA 3.0), VerbNet 3.4 (University of Colorado license), Academic Keyword List by Magali Paquot (CC BY 4.0). See en-plus/NOTICE.txt, CMU-LICENSE.txt, MORPHYNET-README.txt and VN-LICENSE.txt.
- German. UniMorph, MucLex, Wiktionary contributors, OpenThesaurus and UD German GSD. Adapted package under CC BY-SA 4.0. See de/NOTICE.txt and de/OpenThesaurus-LICENSE.txt for source attribution and the alternative license.
- Latin and Ancient Greek. UniMorph, LatInfLexi for Latin, and the Ancient Greek and Latin Dependency Treebank (Perseus Digital Library, Tufts University). The notices in la/NOTICE.txt and grc/NOTICE.txt list original CC BY-SA 3.0, 3.0 US and 4.0 terms. Combined adaptations use CC BY-SA 4.0.

Keep attribution, source links and modification notes for CC material. Share adaptations under the applicable license and do not impose new restrictions on covered data. See https://creativecommons.org/licenses/by/4.0/ and https://creativecommons.org/licenses/by-sa/4.0/. Other versions are linked in the individual notices.

## Книги, оформление и звук / Books, artwork and audio

- Platinum Readers. The title, author, source and rights for each item are recorded in licenses/readers.txt and in the catalogue. The historical editions are identified separately from newly authored educational texts, translations, questions and card examples. Preserve attribution to Aesop / Joseph Jacobs, Jules Renard and Gotthold Ephraim Lessing. New material is not assigned the public-domain status of the underlying historical work.
- Adobe Source Serif 4, SIL Open Font License 1.1. Retain fonts/SourceSerif4-OFL.txt. Follow the reserved font name provisions for modified fonts. Platinum Pixel UI is generated from local glyphs using tools/build-platinum-pixel-font.py.
- The room uses two excerpts of “Whiskers’ purr edit”, recorded by Adam Cuerden and edited by X!, marked public domain at Wikimedia Commons. Source, offsets and processing notes are in licenses/room.txt. Additional sound effects are generated procedurally. Operating-system speech voices are not redistributed.
- Icons, pixel artwork, covers and exercises are project assets. Private cover packs, personal dictionaries and imported books are outside this inventory. Confirm ownership and distribution terms of project artwork and any externally supplied material before public release.

## Движки и программы / Software

- Electron (MIT). Electron's LICENSE and LICENSES.chromium.html accompany packaged runtimes in the application root on Windows and Contents/Resources/Electron-licenses on macOS. This includes the component notices of Chromium and Node.js. Do not remove these files.
- PDF.js and its worker (Apache 2.0), plus PDF support files. Keep assets/pdf-support/LICENSE and the individual LICENSE files under cmaps (Adobe), iccs (CC0), standard_fonts (Foxit / PDFium and Liberation) and wasm (JBIG2, OpenJPEG, QCMS, QuickJS and bindings). Liberation's GPL 2 text includes special font exceptions. Preserve the original license for each file.
- pdf-lib, standard-fonts, UPNG, pako (MIT and Zlib) and tslib (0BSD). See licenses/pdf-lib.txt and licenses/npm.txt.
- Tesseract.js, Tesseract.js-core and the underlying Tesseract fork use Apache 2.0. English, French, German and Russian LSTM data originate from the Tesseract trained data collections. See assets/ocr/NOTICE.txt, tesseract-license.txt, tesseract-core-license.txt and worker.min.js.LICENSE.txt. The npm wrappers declare MIT. Only the data files are copied from these wrappers.
- This software is based in part on the work of the Independent JPEG Group. Leptonica, libjpeg, libpng, libtiff, GIFLIB, WebP, zlib, OpenLibm and the bundled OCR worker's buffer, ieee754 and base64-js notices are included in licenses/ocr-components.txt. See licenses/npm.txt for the remaining worker dependencies and the upstream core's modification history.
- ts-fsrs (MIT), srs-kit (BSD 3-Clause), @caitun/speex (MIT) and libspeex (BSD). See licenses/ts-fsrs-MIT.txt, licenses/caitun-speex-MIT.txt, licenses/libspeex-BSD.txt and licenses/npm.txt.
- licenses/inventory.json records both npm lockfiles including optional, build-only and other-platform entries. Inclusion there does not imply a binary is distributed. Development tools and their licenses remain separate from application components.

## Воспроизводимая проверка

Из корня исходников после npm ci выполните npm run build:desktop. Затем выполните node tools/desktop-licenses.mjs --check desktop/dist --require-starter. Для намеренно облегчённой сборки опустите --require-starter. Проверка не требует сети. Итоговый архив каждого целевого пакета сверяет desktop/test/packages.py. При обновлении зависимостей нужно повторить проверку состава и условий, включая встроенные компоненты WASM и worker. Перед публичной поставкой приложите соответствующие исходники, сохраните доступ к изменяемым языковым данным и проверьте применение условий распространения для нужной страны.
