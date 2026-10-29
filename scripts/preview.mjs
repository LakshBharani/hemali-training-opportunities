import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const [template, data] = await Promise.all([
  readFile(new URL('page.html', root), 'utf8'),
  readFile(new URL('data.json', root), 'utf8'),
]);
const html = template.replace('__DATA__', data.replaceAll('</', '<\\/'));
const server = createServer((request, response) => {
  response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(html);
});
server.listen(4173, '127.0.0.1', () => console.log('Local preview: http://127.0.0.1:4173'));
