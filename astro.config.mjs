import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
// For repo https://github.com/Barcaboy-Ovid/barcas-lab
export default defineConfig({
  site: 'https://barcaboy-ovid.github.io',
  base: '/barcas-lab',
  output: 'static',
  integrations: [react(), { name: 'public-data-guard', hooks: { 'astro:build:start': () => {
    if (existsSync(resolve(process.cwd(), 'src/data/manuscripts.json'))) throw new Error('Private manuscript source is not allowed in this repository build');
  } } }]
});
