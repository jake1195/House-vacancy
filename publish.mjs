import { copyFile, mkdir } from 'node:fs/promises';
import { build } from 'esbuild';

await mkdir('dist', { recursive: true });
await Promise.all(['index.html', 'landlord.html', 'style.css'].map((file) =>
  copyFile(`public/${file}`, `dist/${file}`)
));
await build({
  entryPoints: ['public/app.js', 'public/landlord.js'],
  bundle: true,
  format: 'esm',
  platform: 'browser',
  outdir: 'dist',
});
