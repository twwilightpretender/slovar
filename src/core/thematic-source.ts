import type { Source } from './protocol';

const MAX_SOURCE_BYTES = 16 * 1024 * 1024;

// Recognize the adapter by its exact basename, independent of the chosen folder.
export function thematicStyle(id: string): 'pechoin' | 'dornseiff' | undefined {
  const name = id.split(/[\\/]/).at(-1)?.normalize('NFC').toLowerCase();
  if (name === 'fr-fr thesaurus larousse 1.2.dsl') return 'pechoin';
  if (name && /dornseiff/.test(name) && /\.(mdx|dsl|dsl\.dz)$/.test(name)) return 'dornseiff';
}

export function isThematicSource(source: Source): boolean {
  return (source.format === 'dsl' || source.format === 'mdx') && source.main.size <= MAX_SOURCE_BYTES && !!thematicStyle(source.id);
}
