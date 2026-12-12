/**
 * Headless light session (add-embeddable-widget D1): connect, identify, back up, check, write
 * and verify settings, with no DOM and no storage. The `<anduril-light>` widget is its first user.
 *
 *   idle -> connecting -> reading -> ready -> confirming -> writing -> verifying -> ready | failed
 *
 * One operation runs at a time (D4); a second call rejects with `busy` and leaves the first alone.
 * The connection and the backup stay after `read()` and are reused by `write()` while the same
 * light answers on the same connection (D5). Every backup is handed to the host before any write
 * (D10). A write needs the build the image was made for, a light build whose layout and facts
 * agree with it (D6), the host's narrowing checks (D7), a valid image (D8) and the user's
 * confirmation (D9).
 */
import type { Mcu } from '../lib/mcu';
import type { EepromLayout, LayoutEvidence, ManifestEntry, ReleaseManifest } from '../lib/manifest';
import { matchBuild, type BuildMatch, type CatalogSource } from '../lib/build-match';
import { buildBackupZip, type Backup, type BackupSection } from '../lib/backup';
import { sha256Hex } from '../lib/hash';
import { extractVersion, parseVersionString, type VersionResult } from '../lib/version';
import { decode, diff, type Change } from '../lib/settings';
import { describeChange, type ChangeText } from '../lib/settings-model';
import { layoutsAgree } from '../lib/layout-agree';
import { checkImage } from '../lib/image-check';
import { writeCheck, writeCheckText } from '../lib/write-check';
import { MEMORY_MAPS, formatSerial, formatSignature, mcuForSignature, regionOf, type Protocol } from '../workflow/memory-map';
import { AdapterError, NoDeviceError, type Programmer } from '../workflow/programmer';
import { writeSettingsBlock } from './settings-write';

// ---------------------------------------------------------------- errors

export const ERROR_CODES = [
  'cancelled', 'busy', 'unsupported-browser', 'no-adapter', 'no-light', 'locked',
  'unknown-build', 'mismatch', 'invalid-image', 'connection', 'verify', 'light-changed', 'catalog',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

/** A rejection of `read()` or `write()` (D11); `message` is the text the widget shows. */
export class AndurilLightError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    /** `mismatch`: the field, expected and found value; `invalid-image`: the problems. */
    readonly detail?: { field?: string; expected?: string; found?: string; problems?: string[] },
  ) {
    super(message);
    this.name = 'AndurilLightError';
  }
}

// ---------------------------------------------------------------- state

export interface Progress {
  done: number;
  total: number;
}

export interface SessionDevice {
  mcu: Mcu;
  protocol: Protocol;
  /** `1E 94 21` */
  signature: string;
  /** Factory serial number as uppercase hex; null on ISP MCUs or when unreadable. */
  serial: string | null;
  flashBytes: number;
}

/** A change waiting for confirmation, by meaning. */
export interface PendingChange extends Change {
  text: ChangeText;
}

export type SessionPhase =
  | { name: 'idle' }
  | { name: 'connecting' }
  | { name: 'reading'; section: BackupSection | 'catalog'; progress: Progress }
  | { name: 'ready' }
  | { name: 'confirming'; changes: PendingChange[] }
  | { name: 'writing'; progress: Progress }
  | { name: 'verifying'; progress: Progress }
  | { name: 'failed'; code: ErrorCode; message: string };

/** What the host's keep hook made of the latest backup: its word, or its failure. */
export type KeepState = { kind: 'kept'; word: string } | { kind: 'fault'; message: string };

export interface SessionState {
  phase: SessionPhase;
  /** The adapter last opened: serial UPDI or ISP through a USBasp; null before. */
  adapter: Protocol | null;
  device: SessionDevice | null;
  /** The backup of this session: read before any write, never changed by a write. */
  backup: Backup | null;
  /** The build running on the light; null until the backup is matched. */
  match: BuildMatch | null;
  /** The light's EEPROM as last read or written in this session. */
  eeprom: Uint8Array | null;
  /** Null without a keep hook or before it answered. */
  keep: KeepState | null;
  zipSaved: boolean;
  /** The last error (fault) or a plain message (info), as the widget shows it. */
  notice: { level: 'fault' | 'info'; text: string; code?: ErrorCode } | null;
  /** Number of changes of the last verified write; null otherwise. */
  written: number | null;
  /** Why the catalog could not be read when the light was matched; null when it was read (D11). */
  catalogError: string | null;
}

// ---------------------------------------------------------------- host API

/** Values the host requires of the light (D7); each given one must equal the light's. */
export interface Requirements {
  model?: string;
  mcu?: string;
  /** Build date `YYYY-MM-DD`. */
  build?: string;
  serial?: string;
}

/** The adapter to open when the browser has to ask (D4); the widget's concern, ignored by the session. */
export type AdapterHint = 'updi' | 'usbasp';

export interface ReadOptions {
  require?: Requirements;
  adapter?: AdapterHint;
}

export interface WriteOptions {
  /** Intel HEX text or bytes from EEPROM address 0. */
  eeprom: string | Uint8Array;
  /** The build the image was made for. */
  madeFor: { model: string; build: string };
  require?: Requirements;
  adapter?: AdapterHint;
}

export interface ReadResult {
  model: string | null;
  build: string | null;
  mcu: Mcu;
  /** Catalog name of the build, e.g. `hank-lume-x1`; null for an unknown build. */
  name: string | null;
  serial: string | null;
  eeprom: Uint8Array;
  layout: EepromLayout | null;
  /**
   * How the build was matched (add-defaults-match D4): `identical` when the flash is the catalog
   * hex of an identical build, `defaults` when matched by the build's default values; null for an
   * unknown build.
   */
  evidence: LayoutEvidence | null;
  backup: Backup;
  /** Why the catalog could not be read (the layout is then null); null when it was read. */
  catalogError: string | null;
}

export interface WriteResult {
  changes: { label: string; name: string; from: string; to: string; field: string; old: number; new: number }[];
  /** The EEPROM read back after the write (the light's EEPROM when nothing changed). */
  eeprom: Uint8Array;
}

/** A finished backup, handed to the host (D10). */
export interface BackupHandover {
  backup: Backup;
  zipName: string;
  zip(): Uint8Array;
}

export interface SessionDeps {
  /** Opens an adapter (the widget decides about the chooser and the user gesture; D4). */
  open(): Promise<Programmer>;
  catalog: CatalogSource;
  now?: () => Date;
}

const READ_CHUNK = 256;

const cancelledError = () => new AndurilLightError('cancelled', 'The write was cancelled. Nothing was written.');
const lightChangedError = () => new AndurilLightError('light-changed',
  'Refused: the light\'s settings changed since it was read, so another light may be on the adapter. Nothing was written; the next read or write reads a new backup.');
const catalogError = (why: string) => new AndurilLightError('catalog',
  `Refused: the firmware catalog could not be read (${why}), so the light's build and the image cannot be checked. Nothing was written.`);
const busyError = () => new AndurilLightError('busy', 'The light is busy with another operation. Wait until it has finished.');

const initial = (): SessionState => ({
  phase: { name: 'idle' }, adapter: null, device: null, backup: null, match: null, eeprom: null, keep: null, zipSaved: false, notice: null, written: null, catalogError: null,
});

/** What the light is, for the host's checks: known after the flash is read. */
interface LightFacts {
  model: string | null;
  mcu: string;
  build: string | null;
  serial: string | null;
}

function versionFacts(v: VersionResult): { model: string | null; build: string | null; raw: string | null } {
  return v.status === 'found'
    ? { model: v.version.modelNumber, build: v.version.buildDate, raw: v.version.raw }
    : { model: null, build: null, raw: null };
}

export class Session {
  private s: SessionState = initial();
  private prog: Programmer | null = null;
  private listeners = new Set<(s: SessionState) => void>();
  private backupListeners = new Set<(h: BackupHandover) => void>();
  private running = false;
  /** Start over (or removal of the widget) is under way: new calls are busy until it has finished. */
  private closing = false;
  private current: Promise<unknown> | null = null;
  private decision: { resolve: () => void; reject: (e: AndurilLightError) => void } | null = null;
  /** Called with each new backup and awaited before a confirmation (D10). */
  keepBackup: ((h: BackupHandover) => Promise<string | void> | string | void) | null = null;

  constructor(private deps: SessionDeps) {}

  get state(): SessionState {
    return this.s;
  }

  /** Busy: an operation runs (including a confirmation waiting for the user). */
  get busy(): boolean {
    return this.running || this.closing;
  }

  subscribe(fn: (s: SessionState) => void): () => void {
    this.listeners.add(fn);
    fn(this.s);
    return () => this.listeners.delete(fn);
  }

  onBackup(fn: (h: BackupHandover) => void): () => void {
    this.backupListeners.add(fn);
    return () => this.backupListeners.delete(fn);
  }

  private set(patch: Partial<SessionState>): void {
    this.s = { ...this.s, ...patch };
    for (const fn of this.listeners) {
      try {
        fn(this.s);
      } catch {
        // a listener's error is its own: it must not abort an operation on the light
      }
    }
  }

  // ---------------------------------------------------------------- operations

  /** Connect if needed, read the backup and identify the build. */
  read(opts: ReadOptions = {}): Promise<ReadResult> {
    return this.run(async () => {
      await this.ensureBackup(opts.require);
      const s = this.s;
      const m = s.match!;
      const v = versionFacts(extractVersion(s.backup!.sections.flash.data));
      this.set({ phase: { name: 'ready' } });
      return {
        model: m.kind === 'matched' ? m.entry.modelNumber : v.model,
        build: v.build,
        mcu: s.device!.mcu,
        name: m.kind === 'matched' ? m.entry.name : null,
        serial: s.device!.serial,
        eeprom: s.eeprom!.slice(),
        layout: m.kind === 'matched' ? m.layout : null,
        evidence: m.kind === 'matched' ? m.evidence : null,
        backup: s.backup!,
        catalogError: s.catalogError,
      };
    });
  }

  /** Write the settings of an EEPROM image after the checks and the user's confirmation. */
  write(opts: WriteOptions): Promise<WriteResult> {
    return this.run(async () => {
      const made = opts?.madeFor;
      if (typeof made?.model !== 'string' || typeof made?.build !== 'string' || !made.model.trim() || !made.build.trim()) {
        throw new AndurilLightError('invalid-image', 'Refused: the image does not name the model and build it was made for.');
      }
      if (!(typeof opts.eeprom === 'string' || opts.eeprom instanceof Uint8Array)) {
        throw new AndurilLightError('invalid-image', 'Refused: no EEPROM image was given (Intel HEX text or bytes).');
      }
      // Resolved while the light is read: the device chooser must open first, inside the user gesture.
      const target = this.resolveBuild(made.model.trim(), made.build.trim());
      target.catch(() => undefined);

      await this.ensureBackup(opts.require);
      if (this.s.catalogError) {
        // The backup was read while the catalog was unreachable: try again before refusing.
        this.set({ phase: { name: 'reading', section: 'catalog', progress: { done: 1, total: 1 } } });
        this.set(await this.matchLight(this.s.backup!));
        if (this.s.catalogError) throw catalogError(this.s.catalogError);
      }
      const m = this.s.match!;
      if (m.kind !== 'matched') {
        throw new AndurilLightError('unknown-build', `Refused: the build on this light is not in the catalog with a settings layout${m.entry ? ` (${m.entry.modelNumber} ${m.entry.name})` : ''}, so its settings cannot be written.`);
      }
      // add-defaults-match D6: a build matched by its default values is written only when its EEPROM fits the layout
      const fits = writeCheck(m.layout, this.s.eeprom!, m.evidence);
      if (!fits.writable) {
        throw new AndurilLightError('unknown-build', `Refused: this light's build was matched by its default values (${m.entry.modelNumber} ${m.entry.name}, release ${m.manifest.tag}), and its settings cannot be written safely. ${writeCheckText(fits)} Nothing was written.`);
      }
      let image: { layout: EepromLayout };
      try {
        image = await target;
      } catch (e) {
        // An image made for the light's own build, which the catalog knows only by its default values (vendor firmware).
        const own = this.s.backup!.versionString ? parseVersionString(this.s.backup!.versionString) : null;
        const isOwn = m.evidence === 'defaults' && own?.modelNumber === made.model.trim() && own.buildDate === made.build.trim();
        if (!(e instanceof AndurilLightError && e.code === 'unknown-build' && isOwn)) throw e;
        image = { layout: m.layout };
      }
      const differs = layoutsAgree(image.layout, m.layout);
      if (differs) {
        throw new AndurilLightError('mismatch',
          `Refused: the image was made for ${made.model} ${made.build}, whose settings differ from this light's build (${m.entry.modelNumber} ${m.entry.embeddedVersion?.split('.')[1] ?? m.manifest.tag}) in ${differs.what}: ${differs.image} against ${differs.light}.`,
          { field: differs.what, expected: differs.image, found: differs.light });
      }
      const current = decode(m.layout, this.s.eeprom!);
      const check = checkImage(m.layout, opts.eeprom, current.values);
      if (!check.ok) {
        throw new AndurilLightError('invalid-image', `Refused: the image cannot be written: ${check.problems.join('; ')}.`, { problems: check.problems });
      }
      const changes = diff(m.layout, current.values, check.values);
      if (changes.length === 0) {
        this.set({ phase: { name: 'ready' }, notice: { level: 'info', text: 'The image holds the settings the light has already. Nothing was written.' } });
        return { changes: [], eeprom: this.s.eeprom!.slice() };
      }
      const pending = changes.map((c) => ({ ...c, text: describeChange(m.layout, c) }));
      await this.confirmation(pending);
      return this.writeConfirmed(m.layout, check.values, pending);
    });
  }

  /** The user pressed "write" in the confirmation. */
  confirm(): void {
    const d = this.decision;
    if (this.s.phase.name !== 'confirming' || !d) return;
    this.decision = null;
    d.resolve();
  }

  /** The user pressed "cancel" in the confirmation. */
  cancel(): void {
    const d = this.decision;
    if (this.s.phase.name !== 'confirming' || !d) return;
    this.decision = null;
    d.reject(cancelledError());
  }

  /**
   * Close the connection and drop the session backup. A confirmation is cancelled; another
   * running operation is let finish first. New calls are busy until the session is reset.
   */
  async startOver(): Promise<void> {
    if (this.closing) return;
    this.closing = true;
    try {
      this.cancel();
      await this.current?.catch(() => undefined);
      await this.drop();
      this.set({ ...initial() });
    } finally {
      this.closing = false;
      this.set({});
    }
  }

  markZipSaved(): void {
    if (this.s.backup) this.set({ zipSaved: true });
  }

  handover(): BackupHandover | null {
    const b = this.s.backup;
    return b ? { backup: b, zipName: buildBackupZip(b).name, zip: () => buildBackupZip(b).bytes } : null;
  }

  // ---------------------------------------------------------------- internals

  private async run<T>(op: () => Promise<T>): Promise<T> {
    if (this.running || this.closing) {
      const e = busyError();
      // Shown while the running operation lasts; that operation's own outcome replaces it.
      this.set({ notice: { level: 'fault', text: e.message, code: e.code } });
      throw e;
    }
    this.running = true;
    this.set({ notice: null, written: null });
    const p = (async () => {
      try {
        const result = await op();
        if (this.s.notice?.code === 'busy') this.set({ notice: null });
        return result;
      } catch (e) {
        const err = e instanceof AndurilLightError ? e : new AndurilLightError('connection', `The connection to the light was lost (${(e as Error).message}).`);
        const phase: SessionPhase = err.code === 'verify' || err.code === 'connection'
          ? { name: 'failed', code: err.code, message: err.message }
          : this.prog ? { name: 'ready' } : { name: 'idle' };
        this.set({ phase, notice: { level: 'fault', text: err.message, code: err.code } });
        throw err;
      } finally {
        this.running = false;
        this.decision = null;
        this.current = null;
        this.set({}); // listeners see the end of the operation (keys enabled again)
      }
    })();
    this.current = p;
    return p;
  }

  private async drop(): Promise<void> {
    const prog = this.prog;
    this.prog = null;
    if (prog) await prog.disconnect().catch(() => undefined);
  }

  /**
   * Disconnect after a lost connection. The backup stays for "save ZIP" (it holds the settings
   * from before a write), but is never reused: a new connection reads a new one (D5).
   */
  private async lose(): Promise<void> {
    await this.drop();
  }

  /**
   * The session's backup of the connected light: reused when the light on the open connection
   * still answers with the same MCU, signature and serial number, else a new connection and
   * backup. Host requirements are checked before the EEPROM is read or the backup handed over.
   */
  private async ensureBackup(require?: Requirements): Promise<void> {
    if (this.prog && this.s.device && (await this.sameLight())) {
      if (!this.s.backup) return this.readBackup(require);
      const v = versionFacts(extractVersion(this.s.backup.sections.flash.data));
      checkRequirements(require, { model: v.model, mcu: this.s.device.mcu, build: v.build, serial: this.s.device.serial });
      return;
    }
    await this.drop();
    this.set({ device: null, backup: null, match: null, eeprom: null, keep: null, zipSaved: false, catalogError: null });
    await this.connect(require);
    await this.readBackup(require);
  }

  /** The open connection still reaches the light the backup was read from. */
  private async sameLight(): Promise<boolean> {
    const prog = this.prog!;
    const d = this.s.device!;
    try {
      const sig = await prog.readSignature();
      if (formatSignature(sig) !== d.signature) return false;
      const serial = await readSerial(prog, d.mcu);
      return serial === d.serial;
    } catch {
      return false;
    }
  }

  private async connect(require?: Requirements): Promise<void> {
    this.set({ phase: { name: 'connecting' } });
    let prog: Programmer;
    try {
      prog = await this.deps.open();
    } catch (e) {
      if (e instanceof AndurilLightError) throw e;
      if ((e as Error).name === 'NotFoundError') throw new AndurilLightError('no-adapter', 'No adapter was chosen.');
      if (e instanceof AdapterError) throw new AndurilLightError('no-adapter', e.message);
      throw new AndurilLightError('no-adapter', `The adapter could not be opened (${(e as Error).message}).`);
    }
    this.set({ adapter: prog.protocol });
    try {
      const info = await prog.connect();
      if (info.locked || !info.signature) {
        await prog.disconnect().catch(() => undefined);
        throw new AndurilLightError('locked', 'The light is locked: its lock bits prevent reading memory, so no backup can be made. Nothing was erased or written; unlocking needs the full page.');
      }
      const mcu = mcuForSignature(info.signature);
      const signature = formatSignature(info.signature);
      if (!mcu) {
        await prog.disconnect().catch(() => undefined);
        throw new AndurilLightError('no-light', `The chip on the adapter (signature ${signature}) is not an MCU of any light in the catalog. Nothing will be written.`);
      }
      const serial = await readSerial(prog, mcu);
      checkRequirements(require, { model: null, mcu, build: null, serial }, ['mcu', 'serial']);
      this.prog = prog;
      this.set({ device: { mcu, protocol: info.protocol, signature, serial, flashBytes: MEMORY_MAPS[mcu].regions.flash.size } });
    } catch (e) {
      if (e instanceof AndurilLightError) {
        if (this.prog !== prog) await prog.disconnect().catch(() => undefined);
        throw e;
      }
      await prog.disconnect().catch(() => undefined);
      const text = e instanceof NoDeviceError || e instanceof AdapterError ? e.message : `No light answered (${(e as Error).message}).`;
      throw new AndurilLightError('no-light', text);
    }
  }

  /** Full backup as the page reads it; the host's model and build checks run after the flash. */
  private async readBackup(require?: Requirements): Promise<void> {
    const prog = this.prog!;
    const device = this.s.device!;
    const map = MEMORY_MAPS[device.mcu];
    const createdAt = (this.deps.now ?? (() => new Date()))();
    const sections = {} as Backup['sections'];
    const total = map.sections.reduce((n, sec) => n + regionOf(map, sec).size, 0);
    let done = 0;
    let version: VersionResult | null = null;
    try {
      for (const section of map.sections) {
        const r = regionOf(map, section);
        const data = new Uint8Array(r.size);
        for (let off = 0; off < r.size; off += READ_CHUNK) {
          this.set({ phase: { name: 'reading', section, progress: { done, total } } });
          const n = Math.min(READ_CHUNK, r.size - off);
          const chunk = await prog.readSection(section, device.mcu, off, n);
          if (chunk.length !== n) throw new Error(`short read in ${section} at offset 0x${off.toString(16)}`);
          data.set(chunk, off);
          done += n;
        }
        sections[section] = { address: r.address, data, sha256: await sha256Hex(data) };
        if (section === 'flash') {
          version = extractVersion(data);
          const v = versionFacts(version);
          checkRequirements(require, { model: v.model, mcu: device.mcu, build: v.build, serial: device.serial });
        }
      }
    } catch (e) {
      if (e instanceof AndurilLightError) throw e;
      await this.lose();
      throw new AndurilLightError('connection', `The connection was lost while reading the light (${(e as Error).message}). No backup was made; reconnect the light and try again.`);
    }
    this.set({ phase: { name: 'reading', section: 'catalog', progress: { done, total } } });
    const v = versionFacts(version!);
    const backup: Backup = {
      mcu: device.mcu,
      signature: device.signature,
      serial: device.serial,
      createdAt,
      modelNumber: v.model,
      versionString: v.raw,
      flashEmpty: version!.status === 'empty',
      sections,
    };
    const { match, catalogError: catalogFault } = await this.matchLight(backup);
    this.set({ backup, match, eeprom: sections.eeprom.data.slice(), zipSaved: false, keep: null, catalogError: catalogFault });
    await this.handOver();
  }

  /** The build on the light; when the catalog cannot be read, unknown with the reason (D11). */
  private async matchLight(backup: Backup): Promise<{ match: BuildMatch; catalogError: string | null }> {
    if (backup.flashEmpty || !backup.versionString) return { match: { kind: 'unknown', reason: 'no-version' }, catalogError: null };
    try {
      return { match: await matchBuild({ flash: backup.sections.flash.data, versionString: backup.versionString, mcu: backup.mcu }, this.deps.catalog), catalogError: null };
    } catch (e) {
      return { match: { kind: 'unknown', reason: 'no-match' }, catalogError: (e as Error)?.message || String(e) };
    }
  }

  /** The backup event, then the keep hook, awaited; neither can stop what follows (D10). */
  private async handOver(): Promise<void> {
    const h = this.handover()!;
    for (const fn of this.backupListeners) {
      try {
        fn(h);
      } catch {
        // a host listener's error is the host's
      }
    }
    const hook = this.keepBackup;
    if (!hook) return;
    try {
      const word = await hook(h);
      this.set({ keep: { kind: 'kept', word: typeof word === 'string' && word.trim() ? word.trim() : 'kept by the page' } });
    } catch (e) {
      this.set({ keep: { kind: 'fault', message: (e as Error)?.message || String(e) } });
    }
  }

  /** The catalog entry and layout of the build an image was made for. */
  private async resolveBuild(model: string, build: string): Promise<{ entry: ManifestEntry; manifest: ReleaseManifest; layout: EepromLayout }> {
    const unknown = () => new AndurilLightError('unknown-build', `Refused: the catalog has no build ${model} ${build} with a settings layout, so the image cannot be read.`);
    const why = (e: unknown) => (e as Error)?.message || String(e);
    let index;
    try {
      index = await this.deps.catalog.index();
    } catch (e) {
      throw catalogError(why(e));
    }
    // A part of the catalog that could not be read may hold the build: then it is `catalog`, not `unknown-build`.
    let fault: string | null = null;
    for (const r of index.releases) {
      let manifest: ReleaseManifest;
      try {
        manifest = await this.deps.catalog.manifest(r.manifest);
      } catch (e) {
        fault ??= why(e);
        continue;
      }
      for (const entry of manifest.entries) {
        if (entry.modelNumber !== model || entry.embeddedVersion !== `${model}.${build}` || !entry.layout) continue;
        let layout: EepromLayout;
        try {
          layout = await this.deps.catalog.layout(manifest, entry.layout);
        } catch (e) {
          fault ??= why(e);
          continue;
        }
        if (!layout.combined) return { entry, manifest, layout };
      }
    }
    throw fault ? catalogError(fault) : unknown();
  }

  private confirmation(changes: PendingChange[]): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      this.decision = { resolve, reject };
      this.set({ phase: { name: 'confirming', changes } });
    });
  }

  private async writeConfirmed(layout: EepromLayout, values: number[][], pending: PendingChange[]): Promise<WriteResult> {
    const prog = this.prog!;
    const mcu = this.s.device!.mcu;
    const planned = this.s.eeprom!;
    let result;
    try {
      // D5: the light is read again after the user's press. Another light on the clip (ISP MCUs
      // have no serial number) or a change during the confirmation shows in its EEPROM.
      this.set({ phase: { name: 'writing', progress: { done: 0, total: 1 } } });
      const now = await prog.readSection('eeprom', mcu, 0, planned.length);
      if (now.length !== planned.length || now.some((b, i) => b !== planned[i])) {
        this.set({ backup: null, match: null, eeprom: null, keep: null, zipSaved: false, catalogError: null });
        throw lightChangedError();
      }
      result = await writeSettingsBlock(prog, mcu, layout, planned, values, (stage, done, total) =>
        this.set({ phase: stage === 'write' ? { name: 'writing', progress: { done, total } } : { name: 'verifying', progress: { done, total } } }));
    } catch (e) {
      if (e instanceof AndurilLightError) throw e;
      await this.lose();
      throw new AndurilLightError('connection', `The connection was lost while writing settings (${(e as Error).message}). Reconnect the light; the settings from before the write are in the backup taken before it.`);
    }
    this.set({ eeprom: result.readBack.slice() });
    if (!result.ok) {
      throw new AndurilLightError('verify', `The settings read back differ from what was written, first at ${result.field}. The settings from before the write are in the backup taken before it.`, { field: result.field });
    }
    const n = pending.length;
    this.set({
      phase: { name: 'ready' },
      written: n,
      notice: { level: 'info', text: `Settings written and verified (${n} ${n === 1 ? 'change' : 'changes'}). The light starts with them after it is disconnected.` },
    });
    return {
      changes: pending.map((c) => ({ label: c.text.label, name: c.text.name, from: c.text.from, to: c.text.to, field: c.label, old: c.old, new: c.new })),
      eeprom: result.readBack.slice(),
    };
  }
}

async function readSerial(prog: Programmer, mcu: Mcu): Promise<string | null> {
  try {
    const bytes = await prog.readSerial(mcu);
    return bytes ? formatSerial(bytes) : null;
  } catch {
    return null;
  }
}

const FIELD_WORD: Record<keyof Requirements, string> = { model: 'model', mcu: 'MCU', build: 'build', serial: 'serial number' };

/** Reject with `mismatch` when a required value differs from the light's (D7). */
function checkRequirements(require: Requirements | undefined, light: LightFacts, only?: (keyof Requirements)[]): void {
  if (!require) return;
  for (const field of only ?? (['model', 'mcu', 'build', 'serial'] as const)) {
    const want = require[field];
    if (want === undefined || want === null || want === '') continue;
    const found = light[field];
    const equal = field === 'serial' ? found?.toUpperCase() === String(want).replace(/\s+/g, '').toUpperCase() : found === String(want);
    if (!equal) {
      throw new AndurilLightError('mismatch', `Refused: the page requires ${FIELD_WORD[field]} ${want}, but the light has ${found ?? 'none'}.`,
        { field, expected: String(want), found: found ?? 'none' });
    }
  }
}
