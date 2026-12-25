import { execFileSync } from 'node:child_process';
import { defineConfig, type Plugin } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { authorSupport } from './tools/author-support.ts';
import { profileLanguages } from './src/linguistics/languages';

// Только для разработки: отдаёт папку со словарями браузеру, чтобы проверять
// весь конвейер без нативного окна выбора папки. В сборку не попадает.
const ROOT = process.env.DICT_ROOT ?? 'F:/словари';
const EXT = /\.(mdx|mdd|dsl|dz|gz|ifo|idx|dict|syn|slob|bgl|gls|zip|css|png|jpe?g|gif|bmp|svg|webp|ico|ttf|otf|woff2?|mp3|wav|ogg|spx|opus)$/i;

function walk(dir: string, rel = ''): { p: string; size: number; mtime: number }[] {
  const out: { p: string; size: number; mtime: number }[] = [];
  for (const e of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
    const r = rel ? rel + '/' + e.name : e.name;
    if (e.isDirectory()) out.push(...walk(dir, r));
    else if (EXT.test(e.name)) {
      const st = fs.statSync(path.join(dir, r));
      out.push({ p: r, size: st.size, mtime: Math.floor(st.mtimeMs) });
    }
  }
  return out;
}

function devDicts(): Plugin {
  return {
    name: 'dev-dicts',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__dicts', (req, res) => {
        const u = new URL(req.url ?? '/', 'http://x');
        if (u.pathname === '/list') {
          res.setHeader('content-type', 'application/json');
          res.end(JSON.stringify(walk(ROOT)));
          return;
        }
        if (u.pathname === '/file') {
          const full = path.resolve(ROOT, u.searchParams.get('p') ?? '');
          if (!full.startsWith(path.resolve(ROOT)) || !fs.existsSync(full)) {
            res.statusCode = 404;
            res.end();
            return;
          }
          res.setHeader('content-length', fs.statSync(full).size);
          fs.createReadStream(full).pipe(res);
          return;
        }
        res.statusCode = 404;
        res.end();
      });
    },
  };
}

function offlineShell(desktop=false): Plugin {
  let output: string;
  return {
    name: 'offline-shell',
    apply: 'build',
    configResolved(config) { output = path.resolve(config.root, config.build.outDir); },
    writeBundle() {
      // Include local PDF.js text extraction resources in the offline shell.
      for(const folder of ['cmaps','standard_fonts','wasm','iccs']){
        fs.cpSync(path.resolve('node_modules/pdfjs-dist',folder),path.join(output,'assets/pdf-support',folder),{recursive:true});
      }
      fs.copyFileSync(path.resolve('node_modules/pdfjs-dist/LICENSE'),path.join(output,'assets/pdf-support/LICENSE'));
      if(desktop){
        fs.rmSync(path.join(output,'sw.js'),{force:true});
        execFileSync(process.execPath,['tools/desktop-ocr.mjs',output]);
        const pack=path.resolve('desktop/packs/Platinum-Start-8.zip');
        if(fs.existsSync(pack)){
          if(createHash('sha256').update(fs.readFileSync(pack)).digest('hex')!=='308b9e6624eaea0a3116dd9db215ddd2aed00969e19883912638b611f62ee865')
            throw Error('Unexpected Platinum-Start-8.zip');
          fs.copyFileSync(pack,path.join(output,'Platinum-Start-8.zip'));
        }
        fs.copyFileSync(path.resolve('desktop/help.html'),path.join(output,'help.html'));
        fs.copyFileSync(path.resolve('desktop/help.en.html'),path.join(output,'help.en.html'));
        if(fs.existsSync('desktop/quick.html'))fs.copyFileSync('desktop/quick.html',path.join(output,'quick.html'));
        execFileSync(process.execPath,['tools/desktop-licenses.mjs',output],{stdio:'inherit'});
        return;
      }
      execFileSync(process.execPath,['desktop/site.cjs',output,'--published']);
      const shell = ['index.html', 'manifest.webmanifest', 'help.html', 'icon.svg',
        'app-icon-192.png', 'app-icon-512.png', 'app-icon-maskable-512.png', 'fonts/SourceSerif4-OFL.txt', 'licenses/caitun-speex-MIT.txt', 'licenses/libspeex-BSD.txt', 'licenses/ts-fsrs-MIT.txt', 'licenses/pdf-lib.txt',
        ...walkAssets(path.join(output, 'assets')).map(file => 'assets/'+file)];
      const serviceWorker = path.join(output, 'sw.js');
      const source = fs.readFileSync(serviceWorker, 'utf8');
      const hash = createHash('sha256').update(source);
      for (const file of shell) hash.update(fs.readFileSync(path.join(output, file)));
      const version = hash.digest('hex').slice(0, 16);
      fs.writeFileSync(serviceWorker, source.replace("'slovar-shell-build'", JSON.stringify('slovar-shell-'+version))
        .replace('/* build shell */ []', JSON.stringify(shell)));
    },
  };
}

function walkAssets(directory: string): string[] {
  return fs.readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile())
    .map(entry => path.relative(directory, path.join(entry.parentPath, entry.name)).replaceAll(path.sep, '/'))
    .sort();
}

// The private build reuses index.html and its dictionary workspace without the local bootstrap.
function privateEntry(unified: boolean): Plugin {
  let output: string;
  return {
    name: 'private-dictionary-entry',
    configResolved(config) { output=path.resolve(config.root,config.build.outDir); },
    writeBundle() { if(unified){
      for(const dir of [...profileLanguages,'en-lex','en-plus','licenses','fonts'])fs.cpSync(path.resolve('public',dir),path.join(output,dir),{recursive:true});
      for(const folder of ['cmaps','standard_fonts','wasm','iccs'])fs.cpSync(path.resolve('node_modules/pdfjs-dist',folder),path.join(output,'assets/pdf-support',folder),{recursive:true});
      fs.copyFileSync(path.resolve('node_modules/pdfjs-dist/LICENSE'),path.join(output,'assets/pdf-support/LICENSE'));
      fs.cpSync(path.resolve('public/assets/platinum-brand'),path.join(output,'assets/platinum-brand'),{recursive:true});
    } },
    transformIndexHtml: {
      order: 'pre',
      handler: html => {
        if (unified) {
          html=html.replaceAll("localStorage.getItem('theme')","null").replaceAll("localStorage.getItem('look')","null").replaceAll("localStorage.getItem('style')","null").replaceAll("localStorage.getItem('pd-interface')","null").replaceAll("localStorage.getItem('pd-lang')","null").replace("const publicShell=true","const publicShell=false");
          const themeScript = html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
          if (!themeScript) throw Error('Missing theme bootstrap');
          const hash = createHash('sha256').update(themeScript.replaceAll('\r\n','\n')).digest('base64');
          const policy = `default-src 'none'; script-src 'self' 'sha256-${hash}'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data: blob:; connect-src 'self'; worker-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'`;
          html = html.replace('<head>', `<head><meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="${policy}">`);
        }
        return html.replace('/src/main.ts', unified ? '/src/private/bootstrap.ts' : '/src/private/main.ts')
          .replace(/<link rel="(?:manifest|icon|apple-touch-icon)"[^>]*>\s*/g, '')
          .replace('src="app-icon-192.png"', 'src="/public/app-icon-192.png"');
      },
    },
  };
}

export default defineConfig(({mode}) => ({
  define:{'import.meta.env.PLATINUM_SUPPORT_JSON': JSON.stringify(authorSupport(process.env.PLATINUM_SUPPORT_FILE))},
  base: './', // сайт живёт в подпапке (имя.github.io/slovar/), абсолютные пути не годятся
  publicDir: ['private','private-unified'].includes(mode) ? false : 'public',
  plugins: ['private','private-unified'].includes(mode) ? [privateEntry(mode === 'private-unified')] : [devDicts(), offlineShell(mode==='desktop')],
  worker: { format: 'es' },
  build: {
    target: 'es2022', outDir: mode === 'desktop' ? 'desktop/dist' : mode === 'private-unified' ? 'server/client/unified-dist' : mode === 'private' ? 'server/client/dist' : 'dist',
    // Keep authored language data independently cacheable across UI releases.
    rolldownOptions: { output: { codeSplitting: { groups: [
      {name:'study-texts',test:/[/\\]core[/\\](?:lexicon[/\\]|reading-patterns\.ts$)/},
    ] } } },
  },
}));
