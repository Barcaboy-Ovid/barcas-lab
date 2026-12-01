// Scan every generated asset against private test strings supplied outside the repository.
// Usage: node qa-private-output.mjs <path-to-private-json-array>
import {readFile, readdir} from 'node:fs/promises';
import path from 'node:path';
const fixture = process.argv[2];
if (!fixture) throw new Error('Provide a private JSON fixture outside the repository.');
const probes = JSON.parse(await readFile(fixture, 'utf8'));
if (!Array.isArray(probes) || !probes.length || probes.some(p => typeof p !== 'string' || !p)) throw new Error('Expected a nonempty array of private strings.');
async function scan(dir) {
  let count = 0;
  for (const entry of await readdir(dir, {withFileTypes:true})) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) count += await scan(file);
    else if (entry.isFile()) {
      const bytes = await readFile(file);
      if (probes.some(probe => bytes.includes(Buffer.from(probe)))) throw new Error(`Private content found in generated asset: ${file}`);
      count++;
    }
  }
  return count;
}
console.log(`Scanned ${await scan('dist')} assets: no private fixture strings found.`);
