import { createRequire } from 'node:module';

/**
 * Express 4 ignores a rejected promise from an async handler: the request would hang.
 * This hands such errors to the error middleware instead (the same fix as the
 * `express-async-errors` package, without the dependency). Express 5 does it natively.
 */
const require = createRequire(import.meta.url);
const Layer = require('express/lib/router/layer.js') as {
  prototype: { handle: (...a: unknown[]) => unknown; handle_request: (req: unknown, res: unknown, next: (err?: unknown) => void) => void; __asyncPatched?: boolean };
};

if (!Layer.prototype.__asyncPatched) {
  Layer.prototype.__asyncPatched = true;
  Layer.prototype.handle_request = function handle(this: { handle: (...a: unknown[]) => unknown }, req, res, next) {
    const fn = this.handle;
    if (fn.length > 3) return next();
    try {
      const out = fn(req, res, next) as { then?: unknown; catch?: (cb: (e: unknown) => void) => void } | undefined;
      if (out && typeof out.then === 'function' && typeof out.catch === 'function') out.catch((err) => next(err ?? new Error('Rejected')));
    } catch (err) {
      next(err);
    }
  };
}
