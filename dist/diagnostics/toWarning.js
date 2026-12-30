import { flattenDiagnosticMessage } from 'typescript/sync';
/** Convert a native compiler diagnostic to a structured Rollup log. */
export default function diagnosticToWarning(diagnostic) {
    const pluginCode = `TS${diagnostic.code}`;
    const warning = {
        pluginCode,
        message: `@rollup/plugin-typescript ${pluginCode}: ${flattenDiagnosticMessage(diagnostic, '\n')}`
    };
    const { fileName, startPosition, endPosition, sourceLines } = diagnostic;
    if (fileName && startPosition) {
        warning.loc = { file: fileName, line: startPosition.line + 1, column: startPosition.character };
        if (sourceLines?.length) {
            const width = String(sourceLines[sourceLines.length - 1].line + 1).length;
            warning.frame = sourceLines.map(({ line, text }) => {
                const source = `${String(line + 1).padStart(width)} | ${text}`;
                if (line !== startPosition.line)
                    return source;
                const length = endPosition?.line === line ? Math.max(1, endPosition.character - startPosition.character) : 1;
                return `${source}\n${' '.repeat(width)} | ${text.slice(0, startPosition.character).replace(/[^\t]/g, ' ')}${'^'.repeat(length)}`;
            }).join('\n');
        }
    }
    return warning;
}
//# sourceMappingURL=toWarning.js.map