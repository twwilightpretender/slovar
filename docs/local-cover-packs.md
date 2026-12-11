# Optional local cover artwork

Platinum generates stable named pixel covers for every dictionary by default.

To use your own original 64 x 80 pixel PNG artwork instead, place an optional
`Slovar covers.json` next to the library's root (not in the application repo).
Its schema is `{"version":1,"covers":{"relative/source.mdx":"BASE64_PNG"}}`.
The keys are the existing relative source IDs, not editable display names.
The app reads the pack when the library is reopened or its cloud copy is
synchronized, and uses the same resolved cover everywhere.

The file is optional, bounded to 512 KiB, and contains only validated PNG data
for existing sources. Foreign IDs, duplicate artwork, ambiguous IDs and
invalid images fall back to generated covers. External URLs are never loaded.
The pack stays with the user's library. The repository ignores it.
Do not place a private pack on a public server or commit it to Git.
