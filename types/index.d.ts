import type { FilterPattern } from '@rollup/pluginutils';
import type { Plugin } from 'rollup';
import type { RawCompilerOptions } from 'typescript/sync';

export interface RollupTypescriptPluginOptions {
  /** Files to compile; defaults to TS files, and JS files when allowJs is enabled. */
  include?: FilterPattern;
  /** Files to exclude from the compilation roots and Rollup loading. */
  exclude?: FilterPattern;
  /** Base directory for filter patterns; defaults to rootDir or the working directory. */
  filterRoot?: string | false;
  /** Explicit config path, or false to ignore tsconfig.json. */
  tsconfig?: string | false;
  /** Additional compiler options; these take precedence over top-level options. */
  compilerOptions?: PartialCompilerOptions;
  /** Respect noEmit and emitDeclarationOnly rather than forcing JavaScript emit. */
  noForceEmit?: boolean;
}

export interface FlexibleCompilerOptions extends RawCompilerOptions {
  [option: string]: unknown;
}

export type EnumCompilerOptions = 'module' | 'moduleResolution' | 'newLine' | 'jsx' | 'target' | 'moduleDetection';

/** Compiler options may use native enums or their tsconfig string equivalents. */
export type JsonCompilerOptions = Omit<RawCompilerOptions, EnumCompilerOptions> &
  { [K in EnumCompilerOptions]?: string | RawCompilerOptions[K] } & { [option: string]: unknown };

export type PartialCompilerOptions = Partial<FlexibleCompilerOptions> | JsonCompilerOptions;
export type RollupTypescriptOptions = RollupTypescriptPluginOptions & PartialCompilerOptions;

/** One-shot TypeScript compilation for Rollup. */
export default function typescript(options?: RollupTypescriptOptions): Plugin;
