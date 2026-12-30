import ts from 'typescript';
import type { CompilerOptions } from 'typescript';

/** Resolve imports with the same options and resolution cache used by the build. */
export default function createModuleResolver(options: CompilerOptions) {
  const cache = ts.createModuleResolutionCache(
    process.cwd(), file => ts.sys.useCaseSensitiveFileNames ? file : file.toLowerCase(), options
  );
  return (moduleName: string, containingFile: string) => {
    const mode = ts.getImpliedNodeFormatForFile(containingFile, undefined, ts.sys, options);
    return ts.resolveModuleName(moduleName, containingFile, options, ts.sys, cache, undefined, mode).resolvedModule;
  };
}
