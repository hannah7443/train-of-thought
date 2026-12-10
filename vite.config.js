import { defineConfig, loadEnv } from 'vite';

// In dev, serve /api/describe from the same handler Vercel runs, so
// `npm run dev` works without the Vercel CLI. Reads AI_API_KEY from .env.local.
function apiDevPlugin() {
  return {
    name: 'api-dev',
    configureServer(server) {
      server.middlewares.use('/api/describe', async (req, res) => {
        const chunks = [];
        for await (const c of req) chunks.push(c);
        req.body = chunks.length ? Buffer.concat(chunks).toString('utf8') : '';
        res.status = (code) => {
          res.statusCode = code;
          return res;
        };
        res.json = (obj) => {
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(obj));
        };
        const mod = await server.ssrLoadModule('/api/describe.js');
        await mod.default(req, res);
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  // Load every var (not only VITE_*) into the dev server's process.env.
  // These never reach the client bundle: only import.meta.env.VITE_* does.
  Object.assign(process.env, loadEnv(mode, process.cwd(), ''));
  return {
    plugins: [apiDevPlugin()],
    build: { target: 'es2020' },
  };
});
