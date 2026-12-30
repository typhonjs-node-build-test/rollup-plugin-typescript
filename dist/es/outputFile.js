import * as path from 'node:path';
import ts from 'typescript';
export function normalizePath(fileName) {
    return fileName.split(path.win32.sep).join(path.posix.sep);
}
export function sourceKey(fileName) {
    const key = normalizePath(path.resolve(fileName));
    return ts.sys.useCaseSensitiveFileNames ? key : key.toLowerCase();
}
export function isDeclarationOutputFile(name) {
    return /\.d\.[cm]?ts(?:\.map)?$/.test(name);
}
/** Capture emitted JS, maps and declaration assets without writing to disk. */
export function createOutputStore() {
    const files = new Map();
    const sourceOutputs = new Map();
    const writeFile = (fileName, data, _bom, _onError, sourceFiles) => {
        const output = path.resolve(fileName);
        files.set(output, data);
        if (/\.(?:[cm]?js|jsx)$/.test(output)) {
            for (const source of sourceFiles ?? [])
                sourceOutputs.set(sourceKey(source.fileName), output);
        }
    };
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
    return { files, writeFile, load };
}
//# sourceMappingURL=outputFile.js.map