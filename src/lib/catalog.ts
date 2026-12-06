import type { ModelEntry } from './models';

/** `anduril.<release>.<name>.hex`; names may contain dots (`hank-noctigon-k9.3`). */
const HEX_NAME_RE = /^anduril\.(r[^.]+)\.(.+)\.hex$/;

export interface ParsedHexName {
  file: string;
  release: string;
  name: string;
}

export function parseHexFileName(file: string): ParsedHexName | null {
  const m = HEX_NAME_RE.exec(file);
  return m ? { file, release: m[1], name: m[2] } : null;
}

export interface HexMatch {
  file: string;
  model: ModelEntry;
}

export interface MatchResult {
  matched: HexMatch[];
  /** MODELS entries for which the release has no hex file. */
  modelsWithoutHex: ModelEntry[];
  /** Hex files whose name matches no MODELS entry. */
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
    if (model) {
      matched.push({ file, model });
      usedNames.add(model.name);
    } else {
      hexWithoutModel.push(file);
    }
  }

  const modelsWithoutHex = models.filter((m) => !usedNames.has(m.name));
  return { matched, modelsWithoutHex, hexWithoutModel };
}
