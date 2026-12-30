import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import type { PluginContext } from 'rollup';
import { API, JsxEmit, ModuleDetectionKind, ModuleKind, ModuleResolutionKind, NewLineKind, ScriptTarget } from 'typescript/sync';
import type { RawCompilerOptions, ParsedCommandLine } from 'typescript/sync';
import type { PartialCompilerOptions, RollupTypescriptOptions } from '../../types/index.js';
import diagnosticToWarning from '../diagnostics/toWarning.js';

export interface TypeScriptConfig extends Omit<ParsedCommandLine, 'options'> {
  options: RawCompilerOptions;
  autoSetSourceMap: boolean;
}

/** Convert native enum overrides to config spellings for the native JSON parser. */
function convertOverrides(options: PartialCompilerOptions, cwd: string) {
  const json: Record<string, unknown> = { ...options };
  const enums = { module: ModuleKind, moduleResolution: ModuleResolutionKind, target: ScriptTarget,
    jsx: JsxEmit, newLine: NewLineKind, moduleDetection: ModuleDetectionKind };
  for (const [name, values] of Object.entries(enums)) {
    const value = json[name];
    if (typeof value !== 'number') continue;
    let spelling = (values as Record<number, string>)[value];
    if (name === 'jsx') {
      if (spelling === 'ReactJSX') spelling = 'react-jsx';
      if (spelling === 'ReactJSXDev') spelling = 'react-jsxdev';
      if (spelling === 'ReactNative') spelling = 'react-native';
    }
    json[name] = spelling?.toLowerCase() ?? String(value);
  }
  // Plugin path overrides are relative to the working directory, not the config file.
  for (const name of ['rootDir', 'outDir', 'declarationDir', 'tsBuildInfoFile', 'baseUrl', 'outFile']) {
    if (typeof json[name] === 'string') json[name] = resolve(cwd, json[name]);
  }
  for (const name of ['rootDirs', 'typeRoots']) {
    const values = json[name];
    if (Array.isArray(values)) json[name] = values.map(value => typeof value === 'string' ? resolve(cwd, value) : value);
  }
  return json;
}

/** Load the project configuration and apply plugin defaults only after resolving extends. */
export function parseTypescriptConfig(
  configPath: RollupTypescriptOptions['tsconfig'],
  compilerOptions: PartialCompilerOptions,
  noForceEmit: boolean,
  api?: API
): TypeScriptConfig {
  const cwd = process.cwd();
  let file = configPath === false ? undefined : resolve(cwd, configPath || 'tsconfig.json');
  if (file && !existsSync(file)) {
    if (configPath) throw new Error(`Could not find specified tsconfig.json at ${file}`);
    file = undefined;
  }
  const client = api ?? new API({ cwd });
  try {
    const config = file ? client.readConfigFile(file) : { config: {} };
    if (config.error) throw Object.assign(new Error(), diagnosticToWarning(config.error));
    const raw = config.config as { compilerOptions?: Record<string, unknown> };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new Error('@rollup/plugin-typescript: Expected a JSON object in tsconfig.json.');
    }
    // Parse overrides together with the original config so that options such as allowJs
    // participate in native root discovery and inherited options retain their base paths.
    const parsed = client.parseJsonConfigFileContent({ ...raw,
      compilerOptions: { ...raw.compilerOptions, ...convertOverrides(compilerOptions, cwd) }
    }, file ? { configFileName: file } : { configDirectory: cwd });
    const options: RawCompilerOptions = { ...parsed.options };
    options.module ??= options.moduleResolution === ModuleResolutionKind.NodeNext
      ? ModuleKind.NodeNext : options.moduleResolution === ModuleResolutionKind.Node16 ? ModuleKind.Node16 : ModuleKind.ESNext;
    options.target ??= ScriptTarget.ES2024;
    options.skipLibCheck ??= true;
    const moduleName = ModuleKind[options.module];
    options.moduleResolution ??= moduleName === 'NodeNext' ? ModuleResolutionKind.NodeNext
      : ['Node16', 'Node18', 'Node20'].includes(moduleName) ? ModuleResolutionKind.Node16 : ModuleResolutionKind.Bundler;
    options.noResolve = false;
    if (!noForceEmit) {
      options.noEmit = false;
      options.emitDeclarationOnly = false;
    }
    let autoSetSourceMap = false;
    if (options.inlineSourceMap) {
      options.inlineSourceMap = false;
      options.sourceMap = true;
    } else if (options.sourceMap === undefined) {
      options.sourceMap = true;
      options.inlineSources ??= true;
      autoSetSourceMap = true;
    }
    return { ...parsed, options, autoSetSourceMap };
  } finally {
    if (!api) client.close();
  }
}

/** Reject unsupported compilation modes before creating a program. */
export function validateCompilerOptions(context: PluginContext, config: TypeScriptConfig) {
  const options = config.options;
  for (const name of ['incremental', 'composite', 'tsBuildInfoFile', 'outFile'] as const) {
    if (options[name]) context.error(`@rollup/plugin-typescript: '${name}' is not supported by this fork.`);
  }
  if (config.projectReferences?.length) {
    context.error('@rollup/plugin-typescript: Project references are not supported by this fork.');
  }
  if (!['ES2015', 'ES2020', 'ES2022', 'ESNext', 'Node16', 'Node18', 'Node20', 'NodeNext', 'Preserve']
    .includes(ModuleKind[options.module!])) {
    context.error('@rollup/plugin-typescript: An ESM-compatible TypeScript module kind is required.');
  }
}

export function emitParsedOptionsErrors(context: PluginContext, parsed: TypeScriptConfig) {
  if (parsed.errors.length) {
    parsed.errors.forEach(error => context.warn(diagnosticToWarning(error)));
    context.error("@rollup/plugin-typescript: Couldn't process compiler options");
  }
}
