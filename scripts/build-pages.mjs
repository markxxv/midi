// GitHub Pages serves main:/ without running npm, so publish the Vite output
// alongside the source. Never copy or delete files outside the output paths.
import { cp, rm } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const dist = new URL('dist/', root);
const assets = new URL('pages-assets/', root);

await rm(assets, { recursive: true, force: true });
await cp(new URL('pages-assets/', dist), assets, { recursive: true });
await cp(new URL('index.html', dist), new URL('index.html', root));
await cp(new URL('demo.mid', dist), new URL('demo.mid', root));
