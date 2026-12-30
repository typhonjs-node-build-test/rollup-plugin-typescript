import { flattenDiagnosticMessage } from 'typescript/sync';
import type { API, Diagnostic, ModuleResolver } from 'typescript/sync';
import type { PluginContext } from 'rollup';
import type { TypeScriptConfig } from './options/tsconfig.js';
import { emitDiagnostics } from './diagnostics/emit.js';
import { createOutputStore } from './outputFile.js';

/** Create a fresh native program, report diagnostics and capture one complete emit. */
export default function compile(context: PluginContext, api: API, config: TypeScriptConfig, resolver: ModuleResolver) {
  const program = api.createProgram(config.fileNames, config.options, { moduleResolver: resolver });
  try {
    const output = createOutputStore(api);
    const seen = new Set<string>();
    const report = (diagnostics: readonly Diagnostic[]) => emitDiagnostics(context, config.options,
      diagnostics.filter(diagnostic => {
        const key = JSON.stringify([diagnostic.code, diagnostic.fileName, diagnostic.pos, diagnostic.end,
          flattenDiagnosticMessage(diagnostic, '\n')]);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      }));

    report([
      ...program.getGlobalDiagnostics(),
      ...program.getProgramDiagnostics(),
      ...program.getSyntacticDiagnostics(),
      ...program.getSemanticDiagnostics(),
      ...(config.options.declaration ? program.getDeclarationDiagnostics() : [])
    ]);
    const result = program.emitToString();
    report(result.diagnostics);
    output.capture(result.outputFiles);
    return output;
  } finally {
    program.dispose();
  }
}
