import { afterEach, expect, test } from 'vitest';
import { rollup, VERSION } from 'rollup';
import { API, ScriptTarget, ModuleKind, JsxEmit } from 'typescript/sync';
import typescript from '../src/index.ts';
import { parseTypescriptConfig } from '../src/options/tsconfig.js';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const fixtures = fileURLToPath(new URL('./fixtures/', import.meta.url));
const originalCwd = process.cwd();
const projects = [];
const bundles = [];

afterEach(async () => {
  process.chdir(originalCwd);
  try {
    await Promise.all(bundles.splice(0).map(bundle => bundle.close()));
  } finally {
    for (const project of projects.splice(0)) rmSync(project, { recursive: true, force: true });
  }
});

function project(files, config = {}) {
  // Keep projects under the test directory so TypeScript can resolve installed peer packages.
  const root = mkdtempSync(join(dirname(fixtures), '.essential-'));
  projects.push(root);
  const all = {
    'package.json': JSON.stringify({ type: 'module' }),
    'tsconfig.json': JSON.stringify({ compilerOptions: { types: [], ...config.compilerOptions },
      include: ['src/**/*'], ...Object.fromEntries(Object.entries(config).filter(([key]) => key !== 'compilerOptions')) }),
    ...files
  };
  for (const [name, content] of Object.entries(all)) {
    const file = join(root, name);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
  }
  return { root, input: join(root, 'src/main.ts'), tsconfig: join(root, 'tsconfig.json') };
}

async function build(input, pluginOptions, rollupOptions = {}, extraPlugins = []) {
  const warnings = [];
  const bundle = await rollup({
    input,
    plugins: [typescript(pluginOptions), ...extraPlugins],
    onwarn(warning) { warnings.push(warning); },
    ...rollupOptions
  });
  bundles.push(bundle);
  return { bundle, warnings };
}

async function fromFixture(name, entry = 'main.ts', options = {}, rollupOptions = {}) {
  const root = join(fixtures, name);
  return build(join(root, entry), { tsconfig: join(root, 'tsconfig.json'), types: [], ...options }, rollupOptions);
}

async function generate(bundle, options = {}) {
  return (await bundle.generate({ format: 'es', ...options })).output;
}

async function evaluate(bundle) {
  const [{ code }] = await generate(bundle, { format: 'cjs' });
  const module = { exports: {} };
  new Function('module', 'exports', code)(module, module.exports);
  return module.exports;
}

// Compilation and resolution

test('compiles TypeScript to ESM using the plugin source entry', async () => {
  const p = project({ 'src/main.ts': 'export const answer: number = 42;' });
  const { bundle, warnings } = await build(p.input, { tsconfig: p.tsconfig });
  expect((await generate(bundle))[0].code).toContain('export');
  expect((await evaluate(bundle)).answer).toBe(42);
  expect(warnings).toEqual([]);
});

test('downlevels modern syntax to ES2018', async () => {
  const p = project({ 'src/main.ts': 'export const get = (obj?: { x: number }) => obj?.x ?? 7;' });
  const { bundle } = await build(p.input, { tsconfig: p.tsconfig, target: 'es2018' });
  const [{ code }] = await generate(bundle);
  expect(code).not.toContain('?.');
  expect(code).not.toContain('??');
  expect((await evaluate(bundle)).get()).toBe(7);
});

test('compiles mixed TS and JS without modifying the JS source', async () => {
  const root = join(fixtures, 'allow-js-from-ts');
  const source = join(root, 'src/util.js');
  const before = readFileSync(source);
  const { bundle } = await fromFixture('allow-js-from-ts', 'src/main.ts');
  expect((await evaluate(bundle))()).toEqual([7, 9]);
  const [{ code }] = await generate(bundle);
  expect(code).not.toContain('?.');
  expect(code).not.toContain('??=');
  expect(readFileSync(source)).toEqual(before);
});

test('compiles a JS entry with allowJs', async () => {
  const { bundle } = await fromFixture('allow-js-downlevel', 'src/main.js');
  expect((await evaluate(bundle))()).toEqual([1, 123]);
});

test('supports JSDoc checking with checkJs', async () => {
  const p = project({ 'src/main.js': '/** @type {number} */\nexport const answer = "wrong";' },
    { compilerOptions: { rootDir: 'src', allowJs: true, checkJs: true, noEmitOnError: true } });
  await expect(build(join(p.root, 'src/main.js'), { tsconfig: p.tsconfig }))
    .rejects.toMatchObject({ pluginCode: 'TS2322' });
});

test('resolves extensionless imports, .js specifiers and dynamic imports', async () => {
  const p = project({
    'src/main.ts': 'import { x } from "./one"; import { y } from "./two.js"; export const result = x+y; export const lazy = () => import("./lazy");',
    'src/one.ts': 'export const x: number = 1;',
    'src/two.ts': 'export const y: number = 2;',
    'src/lazy.ts': 'export default 42;'
  });
  const { bundle, warnings } = await build(p.input, { tsconfig: p.tsconfig });
  const output = await generate(bundle, { dir: join(p.root, 'dist') });
  expect(output.filter(file => file.type === 'chunk')).toHaveLength(2);
  expect(output.find(file => file.isEntry).dynamicImports).toHaveLength(1);
  expect(warnings).toEqual([]);
});

test('resolves NodeNext conditional package types', async () => {
  const { bundle, warnings } = await fromFixture('nodenext-module', 'index.ts', {}, { external: ['foo'] });
  expect((await generate(bundle))[0].imports).toContain('foo');
  expect(warnings).toEqual([]);
});

test('derives NodeNext module kind from explicit NodeNext resolution', async () => {
  const { bundle, warnings } = await fromFixture('nodenext-resolution', 'index.ts', {}, { external: ['foo'] });
  expect((await generate(bundle))[0].imports).toContain('foo');
  expect(warnings).toEqual([]);
});

test('includes ambient declaration roots without loading them into Rollup', async () => {
  const { bundle, warnings } = await fromFixture('included-declarations', 'main.ts', {},
    { external: ['declared-module'] });
  expect((await generate(bundle))[0].imports).toContain('declared-module');
  expect(warnings).toEqual([]);
});

test('resolves a Rollup raw importer ID using its ESM condition', async () => {
  const root = join(fixtures, 'resolve-importer-raw-id');
  const plugin = typescript({ tsconfig: join(root, 'tsconfig.json'), types: [] });
  plugin.buildStart.call({ meta: { watchMode: false }, warn() {}, error(message) { throw new Error(message); } });
  const importer = join(root, 'entry.mts');
  try {
    expect(plugin.resolveId.call({}, '#dep', `${importer}?attributes=%7B%7D`, { importerRawId: importer }))
    .toBe(join(root, 'imported-import.ts'));
    expect(plugin.load.call({}, `${importer}?attributes=%7B%7D`, { rawId: importer }).code).toContain('target');
  } finally {
    plugin.buildEnd.call({});
  }
});

test.skipIf(Number(VERSION.split('.')[0]) < 5)('loads TypeScript imported with Rollup 5 import attributes', async () => {
  const { bundle } = await fromFixture('import-attributes', 'entry.js');
  const [{ code }] = await generate(bundle);
  expect(code).not.toContain(': number');
  expect(code).toContain('console.log');
});

// Configuration

test('discovers tsconfig.json in the current project', async () => {
  const p = project({ 'src/main.ts': 'export const answer: number = 42;' });
  process.chdir(p.root);
  const { bundle } = await build(p.input, {});
  expect((await evaluate(bundle)).answer).toBe(42);
});

test('can ignore tsconfig.json and use plugin compiler options', async () => {
  const p = project({ 'src/main.ts': 'export const answer: number = 42;', 'tsconfig.json': '{ INVALID' });
  process.chdir(p.root);
  const { bundle } = await build(p.input, { tsconfig: false, types: [], include: '**/*.ts' });
  expect((await evaluate(bundle)).answer).toBe(42);
});

test('rejects a missing explicit tsconfig', async () => {
  const p = project({ 'src/main.ts': 'export const answer = 42;' });
  await expect(build(p.input, { tsconfig: join(p.root, 'missing.json') }))
    .rejects.toThrow('Could not find specified tsconfig.json');
});

test('honors inherited compiler options, including modern module and JSX modes', async () => {
  const p = project({
    'src/main.tsx': 'declare function h(tag: string, props: unknown): unknown; export const element = <div />;',
    'base.json': JSON.stringify({ compilerOptions: { target: 'es2018', module: 'es2022', jsx: 'react', jsxFactory: 'h' } })
  }, { extends: './base.json' });
  const parsed = parseTypescriptConfig(p.tsconfig, {}, false);
  expect(parsed.options.target).toBe(ScriptTarget.ES2018);
  expect(parsed.options.module).toBe(ModuleKind.ES2022);
  const packageConfig = parseTypescriptConfig(join(fixtures, 'tsconfig-extends-module/tsconfig.json'), { types: [] }, false);
  expect(packageConfig.errors).toEqual([]);
  expect(packageConfig.options.jsx).toBe(JsxEmit.React);
  const { bundle } = await build(join(p.root, 'src/main.tsx'), { tsconfig: p.tsconfig });
  expect((await generate(bundle))[0].code).toMatch(/h\(['"]div['"], null\)/);
});

test('accepts mixed numeric/string option overrides and nested precedence', async () => {
  const p = project({ 'src/main.ts': 'export const answer = 42;' }, { compilerOptions: { target: 'es2024' } });
  const parsed = parseTypescriptConfig(p.tsconfig, { target: ScriptTarget.ES2018, module: 'es2022' }, false);
  expect(parsed.options.target).toBe(ScriptTarget.ES2018);
  expect(parsed.options.module).toBe(ModuleKind.ES2022);
  const { bundle } = await build(p.input, { tsconfig: p.tsconfig, target: 'es2018', compilerOptions: { target: 'es2024' } });
  expect((await evaluate(bundle)).answer).toBe(42);
});

test('honors include, exclude and filterRoot for compilation roots', async () => {
  const p = project({ 'src/main.ts': 'export const answer = 42;',
    'src/ignored.ts': 'const bad: string = 5;', 'src/other.ts': 'const bad: string = 5;' });
  const { bundle, warnings } = await build(p.input, { tsconfig: p.tsconfig, filterRoot: join(p.root, 'src'),
    include: ['main.ts', 'ignored.ts'], exclude: 'ignored.ts', noEmitOnError: true });
  expect((await evaluate(bundle)).answer).toBe(42);
  expect(warnings).toEqual([]);
});

// Diagnostics and maps

test('reports compiler option parsing failures', async () => {
  const p = project({ 'src/main.ts': 'export const answer = 42;' });
  await expect(build(p.input, { tsconfig: p.tsconfig, target: 'not-a-target' }))
    .rejects.toThrow("Couldn't process compiler options");
});

test('reports fatal compiler diagnostics with structured TS codes', async () => {
  const p = project({ 'src/main.ts': 'export const answer: number = "wrong";' });
  await expect(build(p.input, { tsconfig: p.tsconfig, noEmitOnError: true }))
    .rejects.toMatchObject({ pluginCode: 'TS2322', loc: { line: 1 } });
});

test('reports nonfatal compiler diagnostics once and still emits', async () => {
  const p = project({ 'src/main.ts': 'export const answer: number = "wrong";' });
  const { bundle, warnings } = await build(p.input, { tsconfig: p.tsconfig, noEmitOnError: false });
  expect(warnings.filter(warning => warning.pluginCode === 'TS2322')).toHaveLength(1);
  expect((await evaluate(bundle)).answer).toBe('wrong');
});

test('emits source maps referring to original sources with sourcesContent', async () => {
  const source = 'export const answer: number = 42;';
  const p = project({ 'src/main.ts': source }, { compilerOptions: { outDir: 'intermediate' } });
  const { bundle } = await build(p.input, { tsconfig: p.tsconfig });
  const [{ map }] = await generate(bundle, { sourcemap: true, file: join(p.root, 'dist/main.js') });
  expect(map.sources.some(name => name.endsWith('src/main.ts'))).toBe(true);
  expect(map.sourcesContent).toContain(source);
  expect(map.mappings.length).toBeGreaterThan(0);
});

test('normalizes inline source maps for Rollup', async () => {
  const p = project({ 'src/main.ts': 'export const answer: number = 42;' });
  const { bundle } = await build(p.input, { tsconfig: p.tsconfig, inlineSourceMap: true, inlineSources: true });
  const [{ map }] = await generate(bundle, { sourcemap: true });
  expect(map.sourcesContent[0]).toContain('answer: number');
});

test('can disable TypeScript and Rollup source maps', async () => {
  const p = project({ 'src/main.ts': 'export const answer: number = 42;' });
  const { bundle, warnings } = await build(p.input, { tsconfig: p.tsconfig, sourceMap: false });
  const [{ map, code }] = await generate(bundle, { sourcemap: false });
  expect(map).toBeNull();
  expect(code).not.toContain('sourceMappingURL');
  expect(warnings).toEqual([]);
});

// Declaration emission

test('emits declarations and declaration maps under declarationDir', async () => {
  const p = project({ 'src/main.ts': 'export const answer: number = 42;' },
    { compilerOptions: { rootDir: 'src', declaration: true, declarationMap: true, declarationDir: 'dist/types' } });
  const { bundle } = await build(p.input, { tsconfig: p.tsconfig });
  const output = await generate(bundle, { dir: join(p.root, 'dist') });
  expect(output.find(file => file.fileName === 'types/main.d.ts').source).toContain('answer: number');
  expect(output.some(file => file.fileName === 'types/main.d.ts.map')).toBe(true);
});

test('honors non-default rootDir for declaration paths', async () => {
  const { bundle } = await fromFixture('declaration-root-dir', 'src/main.ts');
  const output = await generate(bundle, { dir: join(fixtures, 'declaration-root-dir/lib') });
  expect(output.map(file => file.fileName).sort()).toEqual(['main.d.ts', 'main.js']);
});

test('emits implicitly imported type-only declarations but not unrelated sources', async () => {
  const root = join(fixtures, 'implicitly-included-type-only-file');
  const { bundle } = await fromFixture('implicitly-included-type-only-file', 'main.ts',
    { declaration: true, declarationDir: join(root, 'dist/types') });
  const output = await generate(bundle, { dir: join(root, 'dist') });
  const assets = output.filter(file => file.type === 'asset').map(file => file.fileName).sort();
  expect(assets).toEqual(['types/main.d.ts', 'types/should-be-emitted-types.d.ts']);
});

test('rejects declarations without an output directory or outside Rollup output', async () => {
  const p = project({ 'src/main.ts': 'export const answer: number = 42;' });
  const first = await build(p.input, { tsconfig: p.tsconfig, declaration: true });
  await expect(generate(first.bundle, { dir: join(p.root, 'dist') })).rejects.toThrow('outDir');
  const second = await build(p.input, { tsconfig: p.tsconfig, declaration: true, declarationDir: join(p.root, 'elsewhere') });
  await expect(generate(second.bundle, { dir: join(p.root, 'dist') })).rejects.toThrow('inside the Rollup output directory');
});

// Lifecycle and helper integration

test('supports multiple Rollup output configurations from one compilation', async () => {
  const p = project({ 'src/main.ts': 'export const answer: number = 42;' });
  const { bundle } = await build(p.input, { tsconfig: p.tsconfig });
  const [esm] = await generate(bundle);
  const [cjs] = await generate(bundle, { format: 'cjs' });
  expect(esm.code).toContain('export');
  expect(cjs.code).toContain('exports.answer');
});

test('reuses a plugin instance across independent builds with fresh sources', async () => {
  const p = project({ 'src/main.ts': 'export const answer: number = 1;' });
  const plugin = typescript({ tsconfig: p.tsconfig });
  const first = await rollup({ input: p.input, plugins: [plugin] });
  bundles.push(first);
  expect((await evaluate(first)).answer).toBe(1);
  await first.close();
  bundles.pop();
  writeFileSync(p.input, 'export const answer: number = 2;');
  const second = await rollup({ input: p.input, plugins: [plugin] });
  bundles.push(second);
  expect((await evaluate(second)).answer).toBe(2);
});

test.each(['noEmit', 'emitDeclarationOnly'])('respects %s with noForceEmit and another transpiler', async mode => {
  const p = project({ 'src/main.ts': 'export const answer: number = 42;' },
    { compilerOptions: { declaration: true, outDir: 'dist', rootDir: 'src', [mode]: true } });
  const forced = await build(p.input, { tsconfig: p.tsconfig });
  expect((await generate(forced.bundle, { dir: join(p.root, 'dist') }))[0].code).toContain('42');
  const transpiler = { name: 'test-transpiler', transform(code, id) {
    if (id === p.input) {
      const api = new API();
      try {
        return api.transpileModule(code, { fileName: id, compilerOptions: { module: ModuleKind.ESNext } }).outputText;
      } finally {
        api.close();
      }
    }
    return null;
  } };
  const { bundle } = await build(p.input, { tsconfig: p.tsconfig, noForceEmit: true, sourceMap: false }, {}, [transpiler]);
  const output = await generate(bundle, { dir: join(p.root, 'dist') });
  expect(output[0].code).toContain('42');
  expect(output.some(file => file.fileName === 'main.d.ts')).toBe(mode === 'emitDeclarationOnly');
});

test('resolves tslib helpers only when explicitly requested', async () => {
  const p = project({ 'src/main.ts': 'export async function answer(): Promise<number> { return 42; }' });
  const { bundle, warnings } = await build(p.input, { tsconfig: p.tsconfig, target: 'es2016', importHelpers: true });
  expect((await evaluate(bundle)).answer).toBeTypeOf('function');
  expect(await (await evaluate(bundle)).answer()).toBe(42);
  expect(warnings).toEqual([]);
});

test('rejects watch mode and incremental compilation explicitly', async () => {
  const p = project({ 'src/main.ts': 'export const answer = 42;' });
  const plugin = typescript({ tsconfig: p.tsconfig });
  expect(() => plugin.buildStart.call({ meta: { watchMode: true }, error(message) { throw new Error(message); } }))
    .toThrow('Watch mode is not supported');
  await expect(build(p.input, { tsconfig: p.tsconfig, incremental: true })).rejects.toThrow('incremental');
});
