import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'path';
import { existsSync } from 'fs';

// In production, Vercel serves api/**/*.js as serverless functions. Locally,
// this plugin routes /api/* to the same handler files so `npm run dev` works
// without the Vercel CLI. Files under api/_lib are helpers, never routes.
function devApi() {
  return {
    name: 'doggos-dev-api',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const path = (req.url || '').split('?')[0];
        if (!path.startsWith('/api/') || path.includes('/_') || path.includes('..')) return next();
        const file = resolve(__dirname, `.${path}.js`);
        if (!existsSync(file)) return next();
        try {
          const mod = await server.ssrLoadModule(file);
          await mod.default(req, res);
        } catch (err) {
          console.error('[dev-api]', path, err);
          if (!res.headersSent) {
            res.statusCode = 500;
            res.end(JSON.stringify({ error: 'dev_api_error' }));
          }
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  // Expose non-VITE_ vars (server secrets) to the dev API handlers only.
  // They live in process.env on the Node side and are never bundled into src/.
  const env = loadEnv(mode, process.cwd(), '');
  for (const [k, v] of Object.entries(env)) {
    if (process.env[k] === undefined) process.env[k] = v;
  }

  return {
    plugins: [react(), devApi()],
    build: {
      rollupOptions: {
        input: {
          // Internal ops app (password-gated).
          main: resolve(__dirname, 'index.html'),
          // Public customer portal.
          portal: resolve(__dirname, 'portal.html'),
          // Public convivencia consent form.
          consentimiento: resolve(__dirname, 'consentimiento.html'),
        },
      },
    },
  };
});
