import { flattenDiagnosticMessage } from 'typescript/sync';
import { emitDiagnostics } from './diagnostics/emit.js';
import { createOutputStore } from './outputFile.js';
/** Create a fresh native program, report diagnostics and capture one complete emit. */
export default function compile(context, api, config, resolver) {
    const program = api.createProgram(config.fileNames, config.options, { moduleResolver: resolver });
    try {
        const output = createOutputStore(api);
        const seen = new Set();
        const report = (diagnostics) => emitDiagnostics(context, config.options, diagnostics.filter(diagnostic => {
            const key = JSON.stringify([diagnostic.code, diagnostic.fileName, diagnostic.pos, diagnostic.end,
                flattenDiagnosticMessage(diagnostic, '\n')]);
            if (seen.has(key))
                return false;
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
    }
    finally {
        program.dispose();
    }
}
//# sourceMappingURL=program.js.map