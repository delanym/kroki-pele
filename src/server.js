import { createServer as createHttpServer } from 'node:http';
import { NAME, PELE_VERSION } from './config.js';
import { RenderError } from './pool.js';

export function createServer(pool, { maxBodySize }) {
  return createHttpServer(async (request, response) => {
    try {
      // The diagram options in the query string are not used: Pele's are the operator's to set.
      const [path] = request.url.split('?', 1);
      if (path === '/health' && (request.method === 'GET' || request.method === 'HEAD')) {
        return json(response, 200, { status: 'pass', version: { [NAME]: PELE_VERSION } });
      }
      if (path !== `/${NAME}/svg`) return json(response, 404, { error: 'Not Found' });
      if (request.method !== 'POST') {
        response.setHeader('Allow', 'POST');
        return json(response, 405, { error: 'Method Not Allowed' });
      }
      const source = await readBody(request, maxBodySize);
      const svg = await pool.render(source);
      response.writeHead(200, { 'Content-Type': 'image/svg+xml; charset=utf-8' });
      response.end(svg);
    } catch (error) {
      if (!(error instanceof RenderError)) {
        if (request.destroyed && !request.complete) return; // the client went away
        console.error(error);
        return json(response, 500, { error: 'Internal Server Error' });
      }
      if (error.status >= 500) console.error(error.stacktrace ?? error.message);
      // The rest of a body that is too large is not read.
      if (error.status === 413) response.setHeader('Connection', 'close');
      json(response, error.status, { error });
    }
  });
}

async function readBody(request, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > limit) {
      throw new RenderError(413, {
        name: 'LimitError',
        message: `The diagram source is larger than the limit of ${limit} bytes.`,
      });
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

function json(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json' });
  response.end(JSON.stringify(body));
}
