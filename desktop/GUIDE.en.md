# Platinum Dict Desktop 1.0.1

An offline dictionary, reader and flashcard trainer for Windows and macOS. You can try the built-in texts and lessons before adding a single dictionary. The web app and desktop app keep separate local libraries.

[Installation](#installation) · [First session](#first-session) · [Dictionaries and search](#dictionaries-and-search) · [Books and notes](#books-and-notes) · [Practice](#practice) · [Progress](#progress) · [Back up and restore](#back-up-and-restore) · [Troubleshooting](#troubleshooting) · [Run from source](#run-from-source)

## Getting started with 1.0.1

- **Search.** Click the dots beside a suggestion to see every matching dictionary. Click the word to open its entry, then choose **Analyse word** or **Compare**.
- **Quick start.** Press **Esc** on the sample or website import screen to return to the first set of choices. Press **Esc** again to close Quick start and keep the main menu open.
- **Buy me a coffee.** Choose **Save QR** to save a PNG with the same transfer link as before. The SBP payment page lists a limited number of banks. If your bank is missing, try opening the PNG in your banking app’s QR scanner if it supports photos. Some banks do not accept these transfers. Check the recipient and amount before confirming.

## Installation

The [downloads page](https://twwilightpretender.github.io/slovar/desktop/) shows the published version. The stable [desktop-1.0.1 release](https://github.com/twwilightpretender/slovar/releases/tag/desktop-1.0.1) includes eight free dictionaries and 230 texts with 2,300 flashcards. The main app uses your regular **Platinum Dict** profile. The separate [0.9.6-preview.1 sync build](beta/README.md) uses **Platinum Dict Preview**.

**Before updating**, save a [full learning profile](#back-up-and-restore) and check that you can open the backup. If your version predates full backups, export the reader archive and your cards separately. Quit the app, using ⌘Q on a Mac. Keep the backup until you have checked your books, grades and review dates after the update.

**Choose one file** starting with `Platinum-Dict-1.0.1-`. Download `SHA256SUMS.txt` from the same release. On Windows, check **Settings → System → About → System type**. On a Mac, check **Apple menu → About This Mac** for the chip or processor.

| Computer | Installer or disk image | ZIP archive |
| --- | --- | --- |
| Windows 10 or later, x64 | `Windows-x64-Installer.exe` | `Windows-x64.zip` |
| macOS 13 or later, Apple silicon | `macOS-arm64.dmg` | `macOS-arm64.zip` |
| macOS 13 or later, Intel | `macOS-x64.dmg` | `macOS-x64.zip` |

**Check the download before opening it.** In Windows PowerShell, type `Get-FileHash -Algorithm SHA256`. In Terminal on a Mac, type `shasum -a 256`. Add a space, drag the downloaded package into the window and press Enter. Compare all 64 characters with the entry for that filename in `SHA256SUMS.txt`, ignoring case. Stop if the filename is missing or the values differ.

These packages lack publisher signatures and Apple notarization. A matching checksum can detect a damaged download but cannot verify the publisher. Windows or macOS may ask you to confirm the first launch. Continue only if you have verified the file and trust the source. If SmartScreen or Gatekeeper blocks the app, keep system protections enabled. You can use the [web app](https://twwilightpretender.github.io/slovar/) with its own local library.

- **Windows.** Run the EXE installer for your user account and open Platinum Dict from Start. For ZIP, choose **Extract All** in File Explorer, use a fresh folder and open `Platinum Dict.exe` inside it. Both versions use the same local profile.
- **Mac.** Open the DMG, drag Platinum Dict to Applications and eject the disk image. For ZIP, double-click the archive in Finder and move the app to Applications. Launch it from Applications in either case.

## First session

**Moving from the website or another computer?** [Transfer your reader archive](#back-up-and-restore) before adding books. The reader needs an empty library to accept an archive. You can try the built-in sample first. It leaves the reader empty.

On your first launch, select **English** at the top of the welcome screen. Later, use **RU / EN → Apply language** in the main menu. The workspace reloads in English. Native app menus, dialogs and the offline guide follow this setting. System controls can use your computer’s language. Personal notes, dictionary entries and Russian learning material keep their original wording.

Use **Help → Check installation…** to check profile access, free disk space, app files, PDF and OCR resources, and the bundled dictionary archive. **Copy result** copies versions, platform, architecture and results without paths or personal records. This check is offline.

1. Open **Reading → What to read today?** Pick a language and a time budget. Pick an approximate A2–C2 level or leave it on Automatic. Suggestions use words marked as known and books marked as finished. Increase the time or change the level if there are no matches.
2. Select a suggestion or open **Reading → 230 texts with lessons**. Try *The Dog and the Shadow*. Choose **Read** to add it to your shelf or **With translation** for a Russian text alongside it. The collection has 77 English, 77 French and 76 German readings.
3. Return to the lesson from **My books**. Try the comprehension question before revealing the answer. **Study words** adds missing cards from the ten-card lesson and opens a round of up to five. An unchanged lesson keeps your existing reviews when you open it again.
4. Use **Reading → Resume reading** next time. With no saved book, it opens suggestions. **Reading → Start screen…** sets the view that opens on launch and lets you choose shortcuts for the main menu.

The collection includes 230 public-domain works and excerpts, with 10 cards per text. Open **Source and rights** to check the edition. The Russian translations and exercises were prepared with AI assistance. Reading levels are approximate.

## Dictionaries and search

Choose **File → Get 8 free dictionaries** to install the starter pack in a packaged build. It includes six bilingual directions, WordNet and Littré. Alternatively, point **File → Connect dictionary folder…** at a folder you are licensed to use. The app scans its subfolders and remembers the location. Dropping a folder into the window connects it for this session. Switching folders leaves your original files in place.

Keep each MDict .mdx next to its .mdd volumes. StarDict needs matching .ifo, .idx and .dict or .dict.dz files. DSL, DSL.DZ, GLS and SLOB are supported. Keep associated images, styles and audio alongside the dictionary. Let indexing finish and enter a headword. Clear the selected group or language filter if results look sparse.

| Action | Windows | Mac |
| --- | --- | --- |
| Open a book | Ctrl+O | ⌘O |
| Connect a dictionary folder | Ctrl+Shift+O | ⌘⇧O |
| Refresh dictionaries | Ctrl+Shift+R | ⌘⇧R |
| Mini dictionary | Ctrl+Shift+K | ⌘⇧K |
| Find everywhere | Ctrl+Shift+P | ⌘⇧P |
| My books | Ctrl+Shift+B | ⌘⇧B |
| Search all books | Ctrl+Shift+F | ⌘⇧F |
| Read aloud | Ctrl+Shift+L | ⌘⇧L |

**Reading → Find everywhere…** searches dictionary headwords, books on your shelf, cards and notes. Each group shows up to 24 matches. The book group shows the first hit per section. For more occurrences in books, use Search all books. Click a result to return to its source.

The mini dictionary can stay above other windows. In Settings, enable selected-text lookup or double copy for the current session. Select a word in another app and press Ctrl+Alt+K or ⌘⌥K. macOS may require Accessibility permission. Alternatively, copy the same word twice within a second. With double copy enabled, Platinum checks new clipboard text locally. It keeps no clipboard history.

## Books and notes

Open a UTF-8 or UTF-16 TXT, a DRM-free EPUB or a PDF without a password. Each file can be up to 100 MiB. PDFs can have up to 2,000 pages. Switch tabs with Ctrl+Tab or Ctrl+Shift+Tab. Closing a tab leaves the book on your shelf. Use **My books** to see covers and positions, mark a book finished or sort by familiar vocabulary. A ≈ mark indicates an estimate from a sample.

- **Parallel reading.** Open the original, choose the translation control beside the tabs and select a translation from your library or open another file. Adjust alignment if the editions differ. You can link a pair of selected passages and review them later.
- **Reading tools.** Set the language of the current text, then click a word for dictionary lookup. Select a passage to save a quotation or create a card. Bookmarks take you back to saved places. Read aloud uses installed system voices.
- **Scans.** On an image-only PDF, use OCR on selected pages. English, French, German, Russian and combined Russian/English are available. Check the recognized text before opening it in another tab or saving a TXT. The original PDF stays intact.
- **PDF annotations.** Select text for a highlight or underline. To leave a note at a point on the page, clear the selection first. Save PDF writes a separate annotated file. Give it a new filename. Signed or protected documents may restrict annotation export.
- **Obsidian.** Under **Data → Notes for Obsidian…**, select one book or all books. Choose a vault folder or save a ZIP and unpack it there. Open Platinum Index.md. Each export creates a new folder with linked Markdown notes. Edits made in Obsidian stay there.

## Practice

**Your own book.** In the reader, analyze the book or a section. Choose English, French or German. Mark familiar words as known. Use the selection to build a set, optionally targeting 90%, 95% or 98% vocabulary coverage. The estimate assumes you learn the proposed words. Preview the back of each card, including a quotation, translation or same-language definition. Choose suitable dictionaries for the latter two, then edit or skip missing answers.

**Daily practice.** In Flashcards → Sets, select a deck and direction. You can set a daily allowance of 10, 20 or 40 new cards or leave it unlimited. Due reviews stay available. Reveal the answer, compare it with your own and grade it. FSRS tracks recognition and reverse recall separately. Use Undo for an accidental grade.

| Exercise | What to do |
| --- | --- |
| Missing words | In the forward direction, complete the gap with the word or phrase as it appears in the quotation. This option needs suitable saved examples. |
| Weak words | Revisit cards with difficult or missed answers. This option becomes available as your review history grows. |
| By ear | Choose a language and speed. Type what you hear in Dictation, or recall its meaning in Meaning mode when available. Replay with Ctrl+Enter or ⌘↩. Install a system voice or switch back to text if audio is unavailable. |

In focused practice, early cards and replays labelled **Ungraded** leave the schedule unchanged. Grading a listening exercise updates the forward card. To share vocabulary without review history, export a lesson or go to Flashcards → Words → Anki. Open the APKG in Anki or import a two-field TSV with HTML enabled. Check for private quotations before sharing.

## Progress

**Reading → Reading stats** shows reading activity over 7 days, 30 days or 12 calendar months. The timer pauses when you leave the reader, minimize the window or stay idle for a minute. Older sessions without recorded time cannot be reconstructed.

**My progress → Study calendar** shows twelve weeks at a time. Select a day to inspect its activity. The chart reflects saved history. Each topic card stores up to 21 study days and each personal card up to 90. Mark your first book as finished to earn a gold seal. The brass key recognizes 1,000 distinct words marked known or recalled at least twice. A word counts once per language. The moon charm takes 30 active reading or study days, with breaks allowed.

The cat stays in the main menu. Pet, feed and play to build trust. Each type of interaction counts once per day. Try the bookmark or the lamp, and watch the room change with the Moscow seasons. To hear the effects, turn on Sound and open the cat menu → Study sounds. Rain, fireplace, page turns and music have separate switches. Use the main Sound switch to mute the room.

## Back up and restore

For a one-time transfer between computers, choose **Data → Password-protected backup… → Full learning profile**. Open the .pdbak on the destination computer. After checking it, choose **Add only missing cards** in an existing profile. Cards with matching IDs keep their local edits and schedules. The import leaves your existing books and lessons alone. Back up the destination profile first.

Keep your backup on another drive. An encrypted export protects that particular copy. Your active profile and automatic JSON backups remain unencrypted.

| What to save | Portable file | Restore behavior |
| --- | --- | --- |
| Cards, grades and schedules | JSON, up to 16 MiB | Adds missing cards and keeps your local grades on existing cards. |
| Books, positions, quotations, notes, shelf and reading history | .slovar-archive, up to 1 GiB | Requires an empty reader. Review the preview before importing. |

**Password-protected copies**

1. Open **Data → Password-protected backup…**. Select **Full learning profile**. Confirm a password of at least 12 characters and save the .pdbak on another drive. Keep the password safe. It cannot be recovered.
2. On the new computer, go to **Data → Password-protected backup… → Open or restore a backup**. Click **Choose .pdbak file**, enter the password and select **Check backup**. Review the counts before confirming. A full restore needs an empty reader, no cards and no conflicting tutor progress. **Restore profile** restores your books, notes, reading positions, cards, review history and preferences. The app reloads automatically.
3. Reconnect your dictionaries separately. Cloud keys and sync credentials stay on your device. Check restored books and review dates before retiring the old copies.
4. After checking a full or separate backup, choose **Restore only books and notes** if your reader is empty, or **Add only missing cards** for a card transfer. Existing cards keep their grades and schedules. Separate backups can also be exported using **Save without a password…**. Store the resulting JSON or reader archive somewhere private.

**Moving from the browser.** In My progress, download a copy of cards and progress. In the reader, open the personal research archive menu and download the archive. Choose **Data → Transfer data → Import from the website** and select the downloaded files. Automatic desktop backups cover cards only. Find them under **Data → Show card backups**.

## Troubleshooting

- **Possible duplicates.** Open **Data → Duplicates and data integrity**. The report compares both card sides and language, section text in books and loaded dictionary files. Large dictionary samples can give preliminary matches. Run a full check to read matching-size files, verify quotation positions and inspect PDF originals and backup checksums. The report leaves files and review history intact.
- **Interrupted session.** A crashed window can reopen once. Check the last saved work. If dictionaries were skipped after a crash, refresh them from the File menu. The Help menu can save a local diagnostic report for your review.
- **Updates.** Back up your profile and download the new package manually to update the application. Optional checks in Settings cover interface updates only. These may be unavailable. You can continue to use your installed version offline.
- **Other devices.** The stable release uses manual transfer. Automatic sync is available only in the separate [0.9.6-preview.1 build](beta/README.md). In Sync, choose **Host on this computer** for a local server. A second computer needs an SSH tunnel or a separate HTTPS server. Under **My server**, back up the log separately from your study profile.

## Run from source

Use Node.js 24 and npm. From the repository root, install both dependency sets and launch the development build.

```bash
npm ci
npm ci --prefix desktop
npm run desktop
```

The packaged starter dictionary bundle is distributed separately from the Git checkout. You can use your own dictionaries and the included reading lessons without it. See [desktop development](README.md), [packaging](PACKAGING.md), [third-party notices](THIRD-PARTY.md) and [workbook generation](../tools/editions/README.md) for details.
