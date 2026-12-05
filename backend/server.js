const http = require('http');
const fs = require('fs');
const path = require('path');
const dns = require('dns');
const net = require('net');

dns.setDefaultResultOrder('ipv4first');
if (typeof net.setDefaultAutoSelectFamily === 'function') {
  net.setDefaultAutoSelectFamily(false);
}

const { config, getActiveModel, isAiConfigured } = require('./config/env');
const { handleApiRequest, sendJson } = require('./routes/api');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
};

function serveStatic(res, pathname) {
  const cleanPath = (pathname || '/').split('?')[0];
  const baseDir = path.resolve(config.frontendDir);
  const indexFile = path.join(baseDir, 'index.html');
  const relPath = cleanPath === '/' ? 'index.html' : cleanPath.replace(/^\/+/, '');
  const filePath = path.resolve(baseDir, relPath);

  if (!filePath.startsWith(baseDir + path.sep) && filePath !== indexFile) {
    return sendJson(res, 403, { error: 'forbidden' });
  }

  let targetFile = filePath;
  if (!fs.existsSync(targetFile) || fs.statSync(targetFile).isDirectory()) {
    if (path.extname(cleanPath)) {
      return sendJson(res, 404, { error: 'not found' });
    }
    targetFile = indexFile;
  }

  const ext = path.extname(targetFile).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  res.writeHead(200, { 'content-type': contentType });
  fs.createReadStream(targetFile).pipe(res);
}

const server = http.createServer(async (req, res) => {
  try {
    const pathname = (req.url || '/').split('?')[0];
    if (pathname.startsWith('/api/')) {
      return await handleApiRequest(req, res, pathname);
    }
    return serveStatic(res, pathname);
  } catch (err) {
    sendJson(res, err.status || 500, { error: err.message });
  }
});
server.requestTimeout = 600000;

function start() {
  const onListen = () => {
    const hostLabel = config.host || 'localhost';
    console.log(
      `CPNS Studio: http://${hostLabel}:${config.port} [provider=${config.aiProvider}, model=${getActiveModel()}, ai=${isAiConfigured() ? 'ready' : 'local-only'}]`
    );
  };

  if (config.host) {
    server.listen(config.port, config.host, onListen);
  } else {
    server.listen(config.port, onListen);
  }
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
  });
}

if (require.main === module) {
  start();
}

module.exports = {
  server,
  start,
};
