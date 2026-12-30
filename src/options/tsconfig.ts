import { dirname, resolve } from 'node:path';
import type { PluginContext } from 'rollup';
import ts from 'typescript';
import type { CompilerOptions, ParsedCommandLine } from 'typescript';
import type { PartialCompilerOptions, RollupTypescriptOptions } from '../../types/index.js';
import diagnosticToWarning from '../diagnostics/toWarning.js';

export interface TypeScriptConfig extends ParsedCommandLine {
  autoSetSourceMap: boolean;
}

/** Parse plugin overrides, accepting both native enums and tsconfig strings. */
function convertOverrides(options: PartialCompilerOptions, cwd: string) {
  const jsonOptions = { ...options };
  const nativeOptions: Record<string, number> = {};
  for (const name of ['module', 'moduleResolution', 'target', 'jsx', 'newLine', 'moduleDetection']) {
    if (typeof jsonOptions[name] === 'number') {
      nativeOptions[name] = jsonOptions[name];
      delete jsonOptions[name];
    }
  }
  const converted = ts.convertCompilerOptionsFromJson(jsonOptions, cwd);
  return { options: { ...converted.options, ...nativeOptions }, errors: converted.errors };
}

/** Load the project configuration and apply plugin defaults only after resolving extends. */
export function parseTypescriptConfig(
  configPath: RollupTypescriptOptions['tsconfig'],
  compilerOptions: PartialCompilerOptions,
  noForceEmit: boolean
): TypeScriptConfig {
  const cwd = process.cwd();
  let file = configPath === false ? undefined : resolve(cwd, configPath || 'tsconfig.json');
  if (file && !ts.sys.fileExists(file)) {
    if (configPath) throw new Error(`Could not find specified tsconfig.json at ${file}`);
    file = undefined;
  }
  const config = file ? ts.readConfigFile(file, ts.sys.readFile) : { config: {} };
  if (config.error) throw Object.assign(new Error(), diagnosticToWarning(ts, null, config.error));

  const overrides = convertOverrides(compilerOptions, cwd);
  const parsed = ts.parseJsonConfigFileContent(
    config.config, ts.sys, file ? dirname(file) : cwd, overrides.options, file
  );
  parsed.errors.push(...overrides.errors);
  const options = parsed.options;
  options.module ??= options.moduleResolution === ts.ModuleResolutionKind.NodeNext
    ? ts.ModuleKind.NodeNext
    : options.moduleResolution === ts.ModuleResolutionKind.Node16 ? ts.ModuleKind.Node16 : ts.ModuleKind.ESNext;
  options.target ??= ts.ScriptTarget.ES2024;
  options.skipLibCheck ??= true;
  const moduleName = ts.ModuleKind[options.module];
  options.moduleResolution ??= moduleName === 'NodeNext' ? ts.ModuleResolutionKind.NodeNext
    : ['Node16', 'Node18', 'Node20'].includes(moduleName) ? ts.ModuleResolutionKind.Node16
    : ts.ModuleResolutionKind.Bundler;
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
  return { ...parsed, autoSetSourceMap };
}

/** Reject unsupported compilation modes before creating a program. */
export function validateCompilerOptions(context: PluginContext, config: TypeScriptConfig) {
  const options: CompilerOptions = config.options;
  for (const name of ['incremental', 'composite', 'tsBuildInfoFile', 'outFile'] as const) {
    if (options[name]) context.error(`@rollup/plugin-typescript: '${name}' is not supported by this fork.`);
  }
  if (config.projectReferences?.length) {
    context.error('@rollup/plugin-typescript: Project references are not supported by this fork.');
  }
  if (!['ES2015', 'ES2020', 'ES2022', 'ESNext', 'Node16', 'Node18', 'Node20', 'NodeNext', 'Preserve']
    .includes(ts.ModuleKind[options.module!])) {
    context.error('@rollup/plugin-typescript: An ESM-compatible TypeScript module kind is required.');
  }
}

export function emitParsedOptionsErrors(context: PluginContext, parsed: ParsedCommandLine) {
  if (parsed.errors.length) {
    parsed.errors.forEach(error => context.warn(diagnosticToWarning(ts, null, error)));
    context.error("@rollup/plugin-typescript: Couldn't process compiler options");
  }
}
