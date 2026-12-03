'use strict';

const MAX_REQUEST_BYTES = 1024 * 1024;

const readBody = async (request) => {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_REQUEST_BYTES) {
      const error = new Error('Request body is too large.');
      error.statusCode = 413;
      throw error;
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
};

module.exports = async (request, response) => {
  response.setHeader('x-knightbot-proxy', 'active');
  const backendUrl = process.env.KATABUMP_API_URL;
  const apiSecret = process.env.BOT_API_SECRET;
  if (!backendUrl || !apiSecret) {
    response.status(503).json({ error: 'Backend proxy is not configured.' });
    return;
  }

  let target;
  try {
    const incoming = new URL(request.url, 'http://vercel.local');
    const routedPath = incoming.searchParams.get('__proxy_path');
    if (routedPath !== null) {
      const cleanPath = routedPath.replace(/^\/+/, '');
      if (!cleanPath || cleanPath.split('/').some((part) => part === '.' || part === '..') || cleanPath.includes('\\')) {
        throw new Error('Invalid backend route.');
      }
      incoming.pathname = `/api/${cleanPath}`;
      incoming.searchParams.delete('__proxy_path');
    }
    if (!incoming.pathname.startsWith('/api/')) throw new Error('Invalid backend route.');
    target = new URL(`${incoming.pathname}${incoming.search}`, backendUrl);
    const origin = new URL(backendUrl);
    if (target.origin !== origin.origin) throw new Error('Invalid backend route.');
  } catch {
    response.status(500).json({ error: 'Backend URL is invalid.' });
    return;
  }

  const headers = new Headers();
  for (const [name, value] of Object.entries(request.headers)) {
    if (['host', 'connection', 'content-length', 'transfer-encoding'].includes(name.toLowerCase())) continue;
    if (Array.isArray(value)) headers.set(name, value.join(', '));
    else if (value !== undefined) headers.set(name, value);
  }
  headers.set('x-api-key', apiSecret);

  try {
    const body = ['GET', 'HEAD'].includes(request.method) ? undefined : await readBody(request);
    const upstream = await fetch(target, {
      method: request.method,
      headers,
      body,
      signal: AbortSignal.timeout(55_000)
    });
    const responseBody = Buffer.from(await upstream.arrayBuffer());
    response.status(upstream.status);
    for (const name of ['content-type', 'cache-control', 'location', 'retry-after']) {
      const value = upstream.headers.get(name);
      if (value) response.setHeader(name, value);
    }
    response.send(responseBody);
  } catch (error) {
    const statusCode = error.statusCode || (error.name === 'TimeoutError' ? 504 : 502);
    response.status(statusCode).json({
      error: statusCode === 413 ? error.message :
        statusCode === 504 ? 'Backend request timed out.' : 'Could not reach the bot backend.'
    });
  }
};

module.exports.config = {
  api: { bodyParser: false }
};
