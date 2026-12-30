import { fileURLToPath } from 'node:url';
/** Resolve the ESM helper library only when an emitted module actually imports it. */
export function getTsLibPath() {
    try {
        return fileURLToPath(import.meta.resolve('tslib/tslib.es6.mjs'));
    }
    catch {
        return null;
    }
}
//# sourceMappingURL=tslib.js.map