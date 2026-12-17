// Bundles the server into dist/index.js for production (Docker), so a cold start doesn't compile
// TypeScript on the fly. Packages from node_modules stay external; our own code and @hush/shared are inlined.
import { build } from 'esbuild';

await build({
  entryPoints: ['src/index.ts'],
  outfile: 'dist/index.js',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  sourcemap: true,
  logLevel: 'info',
  // Some external packages are CommonJS and call require().
  banner: { js: "import { createRequire as __hushRequire } from 'node:module'; const require = __hushRequire(import.meta.url);" },
  plugins: [
    {
      name: 'external-packages',
      setup(b) {
        b.onResolve({ filter: /^[^./]/ }, (args) => {
          if (args.kind === 'entry-point' || args.path.startsWith('@hush/')) return undefined;
          return { external: true };
        });
      },
    },
  ],
});
