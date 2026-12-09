import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';

function missingPbf204Plugin(): Plugin {
  const publicDir = path.resolve(process.cwd(), 'public');
  const distDir = path.resolve(process.cwd(), 'dist');
  const createMiddleware = (baseDir: string) => (
    req: { url?: string },
    res: { statusCode: number; end: () => void },
    next: () => void
  ) => {
    const urlPath = req.url?.split('?')[0];
    if (urlPath && urlPath.startsWith('/tiles/') && urlPath.endsWith('.pbf')) {
      const fullPath = path.join(baseDir, urlPath);
      if (!fs.existsSync(fullPath)) {
        res.statusCode = 204;
        res.end();
        return;
      }
    }
    next();
  };
  return {
    name: 'missing-pbf-204',
    configureServer(server) {
      server.middlewares.use(createMiddleware(publicDir));
    },
    configurePreviewServer(server) {
      server.middlewares.use(createMiddleware(distDir));
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [missingPbf204Plugin()],
  server: {
    host: true,
    port: 5173,
    strictPort: false,
    watch: {
      ignored: ['**/public/tiles/**'],
    },
  },
  preview: {
    host: true,
    port: 4173,
  },
  build: {
    target: 'es2022',
  },
});
