import * as path from 'node:path';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createFilter } from '@rollup/pluginutils';
import { API } from 'typescript/sync';
import createModuleResolver from './moduleResolution.js';
import { getPluginOptions } from './options/plugin.js';
import { emitParsedOptionsErrors, parseTypescriptConfig, validateCompilerOptions } from './options/tsconfig.js';
import { isOutside, validatePaths, validateSourceMap } from './options/validate.js';
import { isDeclarationOutputFile, normalizePath } from './outputFile.js';
import compile from './program.js';
import { getTsLibPath } from './tslib.js';
export default function typescript(options = {}) {
    const { compilerOptions, include, exclude, filterRoot, noForceEmit, tsconfig } = getPluginOptions(options);
    let config;
    let filter;
    let resolveModule;
    let emitted;
    let api;
    let resolver;
    let declarationOptions;
    function disposeCompiler() {
        const currentApi = api;
        const currentResolver = resolver;
        api = undefined;
        resolver = undefined;
        try {
            currentResolver?.dispose();
        }
        finally {
            currentApi?.close();
        }
    }
    return {
        name: 'typescript',
        buildStart() {
            if (this.meta.watchMode)
                this.error('@rollup/plugin-typescript: Watch mode is not supported by this fork.');
            disposeCompiler();
            let temporaryOutDir;
            try {
                api = new API({ cwd: process.cwd() });
                config = parseTypescriptConfig(tsconfig, compilerOptions, noForceEmit, api);
                emitParsedOptionsErrors(this, config);
                validateCompilerOptions(this, config);
                const opts = config.options;
                declarationOptions = { ...opts };
                // With allowJs, TS otherwise refuses to emit over its input files, even with an in-memory writer.
                if (opts.allowJs && !opts.outDir && !opts.noEmit && !opts.emitDeclarationOnly) {
                    temporaryOutDir = mkdtempSync(path.join(tmpdir(), 'rollup-typescript-'));
                    opts.outDir = temporaryOutDir;
                }
                const defaultInclude = opts.allowJs ? '**/*.{cts,mts,ts,tsx,js,jsx,mjs,cjs}' : '**/*.{cts,mts,ts,tsx}';
                const exclusions = Array.isArray(exclude) ? [...exclude] : exclude ? [exclude] : [];
                if (!include && !exclude)
                    exclusions.push('**/node_modules/**');
                const base = typeof filterRoot === 'string' ? filterRoot : opts.rootDir || process.cwd();
                if (opts.outDir && isOutside(opts.outDir, base)) {
                    exclusions.push(normalizePath(path.join(path.resolve(opts.outDir), '**')));
                }
                filter = createFilter(include || defaultInclude, exclusions, { resolve: filterRoot === false ? false : base });
                config.fileNames = config.fileNames.filter(filter);
                resolver = api.createModuleResolver(opts);
                resolveModule = createModuleResolver(resolver);
                emitted = compile(this, api, config, resolver);
            }
            catch (error) {
                disposeCompiler();
                throw error;
            }
            finally {
                if (temporaryOutDir)
                    rmSync(temporaryOutDir, { recursive: true, force: true });
            }
        },
        resolveId(importee, importer, resolveOptions) {
            if (importee === 'tslib' && config.options.importHelpers) {
                const tslib = getTsLibPath();
                if (!tslib)
                    this.error("@rollup/plugin-typescript: Could not resolve 'tslib'; install it or disable importHelpers.");
                return tslib;
            }
            if (!importer)
                return null;
            const resolved = resolveModule(importee, normalizePath(resolveOptions?.importerRawId || importer));
            if (!resolved || isDeclarationOutputFile(resolved.resolvedFileName) || !filter(resolved.resolvedFileName))
                return null;
            return path.normalize(resolved.resolvedFileName);
        },
        load(id, loadOptions) {
            const rawId = loadOptions?.rawId || id;
            if (!filter(rawId))
                return null;
            return emitted.load(rawId);
        },
        buildEnd() {
            disposeCompiler();
        },
        // A defensive fallback for consumers that close a bundle after a failed build.
        closeBundle() {
            disposeCompiler();
        },
        renderStart(outputOptions) {
            validateSourceMap(this, config.options, outputOptions, config.autoSetSourceMap);
            validatePaths(this, declarationOptions, outputOptions);
        },
        generateBundle(outputOptions) {
            if (!config.options.declaration || config.options.noEmit)
                return;
            const base = outputOptions.dir || (outputOptions.file && path.dirname(outputOptions.file));
            if (!base)
                return;
            for (const [id, source] of emitted.files) {
                if (!isDeclarationOutputFile(id))
                    continue;
                if (isOutside(base, id))
                    this.error(`@rollup/plugin-typescript: Declaration outside output directory: ${id}`);
                this.emitFile({ type: 'asset', fileName: normalizePath(path.relative(base, id)), source });
            }
        }
    };
}
//# sourceMappingURL=index.js.map