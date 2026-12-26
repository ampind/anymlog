import { defineConfig, passthroughImageService } from 'astro/config';
import node from '@astrojs/node';
import tailwind from '@astrojs/tailwind';

export default defineConfig({
  output: 'server',
  adapter: node({
    mode: 'standalone',
  }),
  image: {
    // All site media is served via our sandboxed /media/* route; disable unused sharp /_image optimization endpoint
    service: passthroughImageService(),
  },
  integrations: [
    tailwind({
      applyBaseStyles: true,
    }),
  ],
  security: {
    checkOrigin: false,
  },
  server: {
    port: 4321,
    host: true,
  },
});
