import { DiagnosticCategory } from 'typescript/sync';
import diagnosticToWarning from './toWarning.js';
/** Report native compiler diagnostics through Rollup. */
export function emitDiagnostics(context, options, diagnostics) {
    for (const diagnostic of diagnostics) {
        const warning = diagnosticToWarning(diagnostic);
        if (options.noEmitOnError && diagnostic.category === DiagnosticCategory.Error) {
            context.error(warning);
        }
        else {
            context.warn(warning);
        }
    }
}
//# sourceMappingURL=emit.js.map