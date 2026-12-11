# Offline dictionary audit

Run from the public Slovar checkout with Node 24. Choose a new report file in an existing directory outside the library.

```powershell
node --experimental-transform-types --disable-warning=ExperimentalWarning tools/dictionary-audit.mjs "<library-directory>" "<report-directory>/dictionary-audit.json"
```

The audit uses the app's file grouping, readers, search normalization, and dictionary diagnostics. It opens one source at a time with file-backed `openAsBlob` handles and builds the headword index and loose resource map for that source only. The readers manage their own block caches and decompression. Directory symlinks and symlinked files are skipped.

- **Exhaustive headword checks.** Every indexed record in each source that opens is accounted for. The shared diagnostics count visible and internal records, check visible headwords for opaque identifiers and replacement characters, and count extra visible entries with a matching normalized key. Duplicate keys are observations and can represent valid homonyms or spelling variants.
- **Sampled article checks.** Up to 64 visible records are selected at evenly spaced positions in the reader's original record order, including both endpoints when there is more than one visible record. For fewer than 64 visible records, every visible record is selected. Article reads, replacement characters, direct redirects, and eligible loose DSL resource references are checked within this sample. Article findings describe the sampled records only. Some readers may read additional data to build their headword index.
- **Compatibility and failures.** Grouped formats without a public reader, such as BGL, are counted as unsupported. Sources with a reader that fails to open are counted separately. File and sidecar checks still run for sources that cannot be opened.

The terminal shows aggregate counts. The local JSON adds counts by library-relative source ID. It contains no headword or article text, reader error messages, or absolute paths. The audit reads the library and creates only the specified report, using exclusive creation to protect existing files. A completed audit returns exit code 0 even when it reports findings. A scan or report error returns exit code 1.
