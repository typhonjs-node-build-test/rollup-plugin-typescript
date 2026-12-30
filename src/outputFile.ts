import * as path from 'node:path';
import type { API, EmitOutput } from 'typescript/sync';
import type { SourceDescription } from 'rollup';

export function normalizePath(fileName: string) {
  return fileName.split(path.win32.sep).join(path.posix.sep);
}

export function isDeclarationOutputFile(name: string) {
  return /\.d\.[cm]?ts(?:\.map)?$/.test(name);
}

/** Capture emitted JS, maps and declaration assets without writing to disk. */
export function createOutputStore(api: API) {
  const caseSensitive = api.getCanonicalFileName('A') !== api.getCanonicalFileName('a');
  const sourceKey = (fileName: string) => {
    const key = normalizePath(path.resolve(fileName));
    return caseSensitive ? key : key.toLowerCase();
  };
  const files = new Map<string, string>();
  const sourceOutputs = new Map<string, string>();
  function capture(outputFiles: EmitOutput['outputFiles']) {
    for (const [fileName, { text, sourceFileName }] of outputFiles) {
      const output = path.resolve(fileName);
      files.set(output, text);
      if (sourceFileName && /\.(?:[cm]?js|jsx)$/.test(output)) {
        sourceOutputs.set(sourceKey(sourceFileName), output);
      }
    }
  }
  function load(id: string): SourceDescription | null {
    const output = sourceOutputs.get(sourceKey(id));
    if (!output) return null;
    const code = files.get(output)!;
    const rawMap = files.get(`${output}.map`);
    if (!rawMap) return { code, map: null };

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
