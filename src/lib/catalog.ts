import type { ModelEntry } from './models';

/**
 * `anduril.<release>.<name>.hex` (up to r2026-10-26) or `anduril.m<model number>.<release>.<name>.hex`
 * (from r2026-12-11); names may contain dots (`hank-noctigon-k9.3`). The release starts with `r`,
 * so the optional `m…` part cannot be taken for it.
 */
const HEX_NAME_RE = /^anduril\.(?:m([^.]+)\.)?(r[^.]+)\.(.+)\.hex$/;

export interface ParsedHexName {
  file: string;
  /** Model number written in the file name; null for the older name form. */
  modelNumber: string | null;
  release: string;
  name: string;
}

export function parseHexFileName(file: string): ParsedHexName | null {
  const m = HEX_NAME_RE.exec(file);
  return m ? { file, modelNumber: m[1] ?? null, release: m[2], name: m[3] } : null;
}

export interface HexMatch {
  file: string;
  model: ModelEntry;
}

export interface MatchResult {
  matched: HexMatch[];
  /** MODELS entries for which the release has no hex file. */
  modelsWithoutHex: ModelEntry[];
  /** Hex files whose name matches no MODELS entry, or whose file-name model number disagrees with it. */
  hexWithoutModel: string[];
}

export function matchHexFiles(models: ModelEntry[], hexFiles: string[]): MatchResult {
  const byName = new Map<string, ModelEntry>();
  for (const model of models) byName.set(model.name, model);

  const matched: HexMatch[] = [];
  const hexWithoutModel: string[] = [];
  const usedNames = new Set<string>();

  for (const file of [...hexFiles].sort()) {
    const parsed = parseHexFileName(file);
    const model = parsed ? byName.get(parsed.name) : undefined;
    // A model number in the file name must agree with MODELS: otherwise the two describe different builds.
    if (model && (parsed!.modelNumber === null || parsed!.modelNumber === model.modelNumber)) {
      matched.push({ file, model });
      usedNames.add(model.name);
    } else {
      hexWithoutModel.push(file);
    }
  }

  const modelsWithoutHex = models.filter((m) => !usedNames.has(m.name));
  return { matched, modelsWithoutHex, hexWithoutModel };
}
