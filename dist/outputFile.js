import * as path from 'node:path';
export function normalizePath(fileName) {
    return fileName.split(path.win32.sep).join(path.posix.sep);
}
export function isDeclarationOutputFile(name) {
    return /\.d\.[cm]?ts(?:\.map)?$/.test(name);
}
/** Capture emitted JS, maps and declaration assets without writing to disk. */
export function createOutputStore(api) {
    const caseSensitive = api.getCanonicalFileName('A') !== api.getCanonicalFileName('a');
    const sourceKey = (fileName) => {
        const key = normalizePath(path.resolve(fileName));
        return caseSensitive ? key : key.toLowerCase();
    };
    const files = new Map();
    const sourceOutputs = new Map();
    function capture(outputFiles) {
        for (const [fileName, { text, sourceFileName }] of outputFiles) {
            const output = path.resolve(fileName);
            files.set(output, text);
            if (sourceFileName && /\.(?:[cm]?js|jsx)$/.test(output)) {
                sourceOutputs.set(sourceKey(sourceFileName), output);
            }
        }
    }
    function load(id) {
        const output = sourceOutputs.get(sourceKey(id));
        if (!output)
            return null;
        const code = files.get(output);
        const rawMap = files.get(`${output}.map`);
        if (!rawMap)
            return { code, map: null };
        // TS paths are relative to the emitted map, whereas Rollup resolves from the input module.
        const map = JSON.parse(rawMap);
        if (map.sources.length === 1) {
            map.sources = [normalizePath(path.basename(id))];
            map.sourceRoot = '';
        }
        return { code, map };
    }
    return { files, capture, load };
}
//# sourceMappingURL=outputFile.js.map