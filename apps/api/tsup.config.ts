import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['cjs'],
  platform: 'node',
  target: 'node26',
  bundle: true,
  splitting: false,
  clean: true,
  sourcemap: false,
  noExternal: [
    /^@fastify\//,
    /^@maman\/shared$/,
    /^@supabase\//,
    /^fastify$/,
    /^zod$/
  ]
});
