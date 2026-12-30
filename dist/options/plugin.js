const removedOptions = [
    'cacheDir', 'outputToFilesystem', 'transformers', 'recreateTransformersOnRebuild',
    'typescript', 'tslib'
];
/** Separate plugin options from compiler options. */
export function getPluginOptions(options) {
    for (const name of removedOptions) {
        if (Object.hasOwn(options, name)) {
            throw new Error(`@rollup/plugin-typescript: '${name}' is not supported by this fork.`);
        }
    }
    const { include, exclude, filterRoot, tsconfig, noForceEmit = false, compilerOptions, ...extra } = options;
    return {
        include, exclude, filterRoot, tsconfig, noForceEmit,
        compilerOptions: { ...extra, ...compilerOptions }
    };
}
//# sourceMappingURL=plugin.js.map