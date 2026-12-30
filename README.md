# @rollup/plugin-typescript

Temporary, ESM-only fork of `@rollup/plugin-typescript` for modern one-shot Rollup builds.
The Phase 2 compiler baseline is TypeScript 7.1.2 and uses the native `typescript/sync` API.

## Development

The locked Rollup 5.2.1 development dependency requires Node 22.22.0 or newer and npm 10.9.3 or newer (use a supported Node LTS release).

```sh
npm ci
npm run test:ts
npm run test
```

`npm run test` first builds the plugin using `tsc -p tsconfig.build.json`, then runs the essential Vitest suite. The plugin no longer builds itself using the upstream Rollup TypeScript plugin.

```js
import typescript from '@rollup/plugin-typescript';

export default {
  input: 'src/index.ts',
  output: { file: 'dist/index.js', format: 'es', sourcemap: true },
  plugins: [typescript({ tsconfig: './tsconfig.json' })]
};
```

## Compiler behavior

- A fresh native API client and program are created during each one-shot `buildStart`. The program is disposed after in-memory emission; the native resolver and client are disposed at `buildEnd`, including failed builds. TypeScript diagnostics are reported through Rollup; `noEmitOnError` makes compiler errors fatal.
- JavaScript, source maps, and optional declarations are captured in memory using `Program.emitToString()`. The compiler supplies source-file associations. Rollup resolves ESM imports using `API.createModuleResolver()` with the import resolution condition. No TypeScript emit files are written to the filesystem; Rollup owns the final output.
- Compiler defaults are `module: ESNext`, `target: ES2024`, and `skipLibCheck: true`. Module resolution defaults to `Bundler`, or the matching Node resolution mode for Node16/Node18/Node20/NodeNext modules. An explicit Node16 or NodeNext resolution mode also determines the default module kind. Inherited and explicit compiler settings take precedence over defaults.
- `allowJs` and `checkJs` are supported. A temporary output directory is used when needed to avoid TypeScript's input-overwrite checks and is removed immediately after compilation.
- `tslib` is optional; helper imports are no longer forced. When `importHelpers` is enabled and TypeScript emits a helper import, the plugin resolves the installed ESM helper library.
- Source maps default to enabled with embedded source content. Separate maps are used even when `inlineSourceMap` is requested, so Rollup can compose them.
- Declarations and declaration maps are optional. Set `declarationDir` or `outDir` inside Rollup's output directory; only declaration assets are forwarded to the bundle.
- The compiler program is fixed before Rollup loads modules. Configure the project's roots and imports in `tsconfig.json`; TypeScript files introduced later by other plugins, virtual modules, and arbitrary files outside that program are not compiled dynamically.
- TypeScript must emit ESM-compatible JavaScript for Rollup. In particular, Node16/NodeNext may emit CommonJS depending on the source extension and nearest package's `type`; the fork does not perform CommonJS conversion itself.

## Plugin options

| Option | Description |
| --- | --- |
| `tsconfig` | Explicit path to a config file, or `false` to ignore it. Defaults to `tsconfig.json` in the working directory when present. Config inheritance is supported. |
| `compilerOptions` | Overrides TypeScript options from the config. Options may also be provided at the top level; nested `compilerOptions` take precedence. Native enum values and JSON enum names are accepted. |
| `include` | Filters the compilation roots and Rollup module loading. Defaults to TS files, or TS and JS files when `allowJs` is enabled. |
| `exclude` | Filters out matching files. When neither filter is customized, `node_modules` is excluded from the compilation roots. TypeScript can still follow dependencies for type checking. |
| `filterRoot` | Base for relative filter patterns, defaulting to `rootDir` or the working directory. `false` disables pattern resolution. |
| `noForceEmit` | Respects `noEmit` and `emitDeclarationOnly` when enabled. Otherwise both are forced to `false` so Rollup can receive JavaScript. Another transpilation plugin is needed when no JavaScript is emitted. |

## Removed from the upstream plugin

- Rollup watch mode and TypeScript watch programs.
- Incremental/composite builds, project references, `.tsbuildinfo`, and persistent caches.
- Custom transformers, custom TypeScript compiler instances, and custom `tslib` paths.
- `cacheDir`, `outputToFilesystem`, and transformer recreation options.
- CommonJS package distribution and legacy module-format handling.

Programmatic content mappers and watch mode are not supported by this fork.

The plugin intentionally targets modern ECMAScript and module resolution; use modern compiler options rather than relying on deprecated TypeScript settings.

The upstream history remains in `CHANGELOG.md`; it describes the original plugin, not the feature set of this fork.
