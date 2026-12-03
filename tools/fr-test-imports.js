// Node strips TypeScript types but does not apply Vite's extension resolution.
import { registerHooks } from 'node:module';

registerHooks({
  resolve(specifier, context, next) {
    const localTS = context.parentURL?.endsWith('.ts') && specifier.startsWith('./') && !specifier.includes('.', 2);
    return next(localTS ? specifier+'.ts' : specifier, context);
  },
});
