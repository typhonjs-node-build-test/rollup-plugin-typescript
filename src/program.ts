import ts from 'typescript';
import type { PluginContext } from 'rollup';
import type { ParsedCommandLine } from 'typescript';
import createFormattingHost from './diagnostics/host.js';
import { emitDiagnostics } from './diagnostics/emit.js';
import { createOutputStore } from './outputFile.js';

/** Create a fresh program, report diagnostics and capture one complete emit. */
export default function compile(context: PluginContext, config: ParsedCommandLine) {
  const output = createOutputStore();
  const host = ts.createCompilerHost(config.options);
  const program = ts.createProgram({ rootNames: config.fileNames, options: config.options, host });
  const formatHost = createFormattingHost(ts, config.options);
  const diagnostics = ts.getPreEmitDiagnostics(program);
  emitDiagnostics(ts, context, formatHost, diagnostics);
  const result = program.emit(undefined, output.writeFile);
  const seen = new Set(diagnostics.map(diagnosticKey));
  emitDiagnostics(ts, context, formatHost, result.diagnostics.filter(diagnostic => {
    const key = diagnosticKey(diagnostic);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }));
  return output;
}

function diagnosticKey(diagnostic: ts.Diagnostic) {
  return JSON.stringify([diagnostic.code, diagnostic.file?.fileName, diagnostic.start, diagnostic.length,
    ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n')]);
}
