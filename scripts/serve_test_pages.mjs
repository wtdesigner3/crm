import http from 'http';
import fs from 'fs';
import path from 'path';

const PORT = 8080;
const DIR = path.resolve('scripts');

const server = http.createServer((req, res) => {
  let reqPath = req.url.split('?')[0];
  if (reqPath === '/' || reqPath === '') reqPath = '/test_browser_page.html';

  const filePath = path.join(DIR, reqPath.replace(/^\//, ''));

  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    // SPA fallback: return test_browser_page.html
    const fallbackPath = path.join(DIR, 'test_browser_page.html');
    if (fs.existsSync(fallbackPath)) {
      res.writeHead(200, {
        'Content-Type': 'text/html',
        'Access-Control-Allow-Origin': '*',
      });
      res.end(fs.readFileSync(fallbackPath));
      return;
    }
    res.writeHead(404);
    res.end('Not found');
    return;
  }

  const ext = path.extname(filePath);
  const mimeTypes = {
    '.html': 'text/html',
    '.js': 'application/javascript',
    '.css': 'text/css',
    '.json': 'application/json',
  };

  res.writeHead(200, {
    'Content-Type': mimeTypes[ext] || 'text/plain',
    'Access-Control-Allow-Origin': '*',
  });
  res.end(fs.readFileSync(filePath));
});

server.listen(PORT, () => {
  console.log(`Static test page server listening on http://localhost:${PORT}`);
});
