import { dirname } from 'node:path';
import { ModuleKind } from 'typescript/sync';
import type { ModuleResolver } from 'typescript/sync';

/** Resolve Rollup's ESM imports using the native TypeScript resolver. */
export default function createModuleResolver(resolver: ModuleResolver) {
  return (moduleName: string, containingFile: string) =>
    resolver.resolveModuleName(moduleName, dirname(containingFile), ModuleKind.ESNext).resolvedModule;
}
