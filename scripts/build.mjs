import * as esbuild from 'esbuild';
import { mkdirSync, copyFileSync } from 'fs';

const watch = process.argv.includes('--watch');
mkdirSync('dist', { recursive: true });

const ctx = {
  entryPoints: ['src/index.js'],
  bundle: true,
  format: 'iife',
  globalName: 'ImageGame',
  outfile: 'dist/image-game.js',
  loader: { '.json': 'json', '.css': 'css', '.woff2': 'file', '.woff': 'file', '.ttf': 'file', '.jpg': 'file', '.jpeg': 'file', '.png': 'file', '.webp': 'file' },
  assetNames: 'assets/[name]',
  minify: !watch,
  sourcemap: watch,
  logLevel: 'info',
};

if (watch) {
  const c = await esbuild.context(ctx);
  await c.watch();
  console.log('watching...');
} else {
  await esbuild.build(ctx);
  copyFileSync('src/index.html', 'dist/index.html');
}
