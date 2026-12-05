const { PassThrough } = require('stream');
const { createRequestHandler } = require('../../server');

const appHandler = createRequestHandler({ mode: 'serverless' });

/**
 * Invoke our standard Node HTTP handler in-memory without binding a TCP port.
 * Works for AWS Lambda (API Gateway v1/v2) and Vercel Serverless Functions.
 */
function invokeInMemory(method, urlPath, headers = {}, rawBody = '') {
  return new Promise((resolve, reject) => {
    const req = new PassThrough();
    req.method = method || 'GET';
    req.url = urlPath || '/';
    req.headers = headers;

    const chunks = [];
    let statusCode = 200;
    let resHeaders = {};

    const res = {
      writeHead(code, hdrs = {}) {
        statusCode = code;
        resHeaders = { ...resHeaders, ...hdrs };
      },
      setHeader(k, v) {
        resHeaders[k] = v;
      },
      end(data) {
        if (data) chunks.push(Buffer.isBuffer(data) ? data : Buffer.from(String(data)));
        resolve({
          statusCode,
          headers: resHeaders,
          body: Buffer.concat(chunks).toString('utf8')
        });
      }
    };

    appHandler(req, res).catch(reject);
    if (rawBody) req.write(rawBody);
    req.end();
  });
}

// AWS Lambda / API Gateway handler
exports.handler = async (event) => {
  const method = (event.requestContext && event.requestContext.http && event.requestContext.http.method) || event.httpMethod || 'GET';
  const path = event.rawPath || event.path || '/';
  const query = event.rawQueryString ? `?${event.rawQueryString}` : '';
  const body = event.isBase64Encoded && event.body
    ? Buffer.from(event.body, 'base64').toString('utf8')
    : (event.body || '');

  return invokeInMemory(method, `${path}${query}`, event.headers || {}, body);
};

// Vercel / standard Node (req, res) handler
exports.default = async (req, res) => appHandler(req, res);
