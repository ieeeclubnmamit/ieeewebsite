import { config } from '../config/env.js';

const SENSITIVE_PATTERN = /(Bearer\s+[A-Za-z0-9\-_.]+|password|secret|token|cookie|authorization|PGPASSWORD=\S+)/gi;
const CONN_URI_CRED_PATTERN = /(postgres(?:ql)?|redis):\/\/([^:\s/]+):([^@\s]+)@/gi;

function redactMessage(msg) {
  if (!msg || typeof msg !== 'string') return 'Unknown error';
  return msg
    .replace(CONN_URI_CRED_PATTERN, '$1://$2:[REDACTED]@')
    .replace(SENSITIVE_PATTERN, '[REDACTED]');
}

export function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  let statusCode = err.status || err.statusCode || 500;
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    statusCode = 400;
  }

  console.error('[Error Middleware]', {
    method: req.method,
    url: req.originalUrl,
    status: statusCode,
    error: redactMessage(err.message),
    uid: req.user?.uid || null,
  });

  const publicMessage =
    statusCode >= 500 && !err.expose
      ? 'Internal Server Error. Please try again later.'
      : statusCode >= 500 && config.isProduction && !err.expose
      ? 'Internal Server Error. Please try again later.'
      : err instanceof SyntaxError && statusCode === 400
      ? 'Invalid JSON request payload.'
      : err.message || 'Request could not be processed.';

  res.status(statusCode).json({
    success: false,
    error: publicMessage,
  });
}
