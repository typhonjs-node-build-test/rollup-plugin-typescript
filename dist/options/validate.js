import { dirname, isAbsolute, relative } from 'node:path';
export function validateSourceMap(context, options, output, autoSetSourceMap) {
    if (options.sourceMap && !output.sourcemap && !autoSetSourceMap) {
        context.warn("@rollup/plugin-typescript: Rollup 'sourcemap' option must be set to generate source maps.");
    }
    else if (!options.sourceMap && output.sourcemap) {
        context.warn("@rollup/plugin-typescript: TypeScript 'sourceMap' compiler option must be set to generate source maps.");
    }
}
export function isOutside(base, target) {
    const rel = relative(base, target);
    return rel === '..' || rel.startsWith('../') || rel.startsWith('..\\') || isAbsolute(rel);
}
/** Declaration assets must be emitted within Rollup's output directory. */
export function validatePaths(context, options, output) {
    if (options.noEmit || !(options.declaration || options.declarationMap))
        return;
    const declarationDir = options.declarationDir || options.outDir;
    if (!declarationDir) {
        context.error("@rollup/plugin-typescript: 'outDir' or 'declarationDir' must be specified to generate declaration files.");
    }
    const base = output.dir || (output.file && dirname(output.file));
    if (!base || isOutside(base, declarationDir)) {
        context.error('@rollup/plugin-typescript: Declaration output must be inside the Rollup output directory.');
    }
}
//# sourceMappingURL=validate.js.map