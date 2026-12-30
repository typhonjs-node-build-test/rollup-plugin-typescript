import diagnosticToWarning from './toWarning.js';
/**
 * Emit a Rollup warning or error for a Typescript type error.
 */
export function emitDiagnostic(ts, context, host, diagnostic) {
    const { noEmitOnError } = host.getCompilationSettings();
    // Build a Rollup warning object from the diagnostics object.
    const warning = diagnosticToWarning(ts, host, diagnostic);
    // Errors are fatal. Otherwise emit warnings.
    if (noEmitOnError && diagnostic.category === ts.DiagnosticCategory.Error) {
        context.error(warning);
    }
    else {
        context.warn(warning);
    }
}
export function buildDiagnosticReporter(ts, context, host) {
    return function reportDiagnostics(diagnostic) {
        emitDiagnostic(ts, context, host, diagnostic);
    };
}
/**
 * For each type error reported by Typescript, emit a Rollup warning or error.
 */
export function emitDiagnostics(ts, context, host, diagnostics) {
    if (!diagnostics)
        return;
    diagnostics.forEach(buildDiagnosticReporter(ts, context, host));
}
//# sourceMappingURL=emit.js.map