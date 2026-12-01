// Sitemap of the public pages: the home page and one page per approved project.
// Crawlers only read robots.txt at the domain root, so the personal site's robots.txt points here.
import { projects } from '../data/index.js';

export function GET() {
  const raw = import.meta.env.BASE_URL;
  const root = `https://barcaboy-ovid.github.io${raw.endsWith('/') ? raw : raw + '/'}`;
  const urls = [root, ...projects.map((p) => `${root}projects/${p.id}/`)];
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map((u) => `<url><loc>${u}</loc></url>`).join('')}</urlset>\n`;
  return new Response(body, { headers: { 'Content-Type': 'application/xml' } });
}
