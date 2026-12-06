import { backupFiles, type Backup } from '../lib/backup';
import { isExperimentalMcu } from '../lib/mcu';
import type { ManifestEntry } from '../lib/manifest';
import type { Identification } from '../workflow/identify';
import { STEPS, type Phase, type State, type StepId, type Workflow } from '../workflow/machine';
import { blinkReadout } from './blink';
import { download, html, type Raw } from './dom';

const STEP_TITLE: Record<StepId, string> = {
  connect: 'Connect',
  backup: 'Back up',
  identify: 'Identify',
  offer: 'Choose firmware',
  flash: 'Flash',
  verify: 'Verify',
};

const NO_DEVICE_CAUSES = [
  'The adapter is not a serial UPDI adapter (USBasp kits do not work here).',
  'UPDI, GND or the series resistor is not connected; check the wiring.',
  'The light has no power: insert a charged battery, or power the board.',
  'The pogo pins do not touch the pads. Hold the adapter flat and steady.',
  'Another program (Arduino IDE, avrdude, a serial monitor) still has the port open.',
];

const HELP_LINK = html`<a href="hardware.html" target="_blank" rel="noopener">Which adapter do I need?</a>`;

function pct(done: number, total: number): number {
  return total > 0 ? Math.round((done / total) * 100) : 0;
}

function progressBar(label: string, done: number, total: number): Raw {
  const p = pct(done, total);
  return html`<div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${p}" aria-label="${label}">
    <div class="progress-fill" style="width:${p}%"></div></div><p class="progress-text">${label}: ${p}%</p>`;
}

function entryLabel(e: ManifestEntry): string {
  return `${e.modelNumber} ${e.name}`;
}

export interface WizardOptions {
  serialSupported: boolean;
  /** Called with errors thrown by actions. */
  onError(message: string): void;
}

export class WizardView {
  private urls: string[] = [];
  private lastBackup: Backup | null = null;
  private backupLinks: Raw = html``;

  constructor(private root: HTMLElement, private wf: Workflow, private opts: WizardOptions) {
    root.addEventListener('click', (ev) => {
      const btn = (ev.target as HTMLElement).closest<HTMLButtonElement>('button[data-action]');
      if (btn && !btn.disabled) void this.act(btn.dataset.action!);
    });
    root.addEventListener('change', (ev) => {
      const t = ev.target as HTMLElement;
      if (t instanceof HTMLSelectElement && t.id === 'manual-select') {
        const entry = this.wf.choices().find((e) => e.file === t.value) ?? null;
        this.wf.select(entry);
      }
      if (t instanceof HTMLInputElement && t.id === 'restore-file' && t.files?.[0]) {
        const f = t.files[0];
        void f.text().then((text) => this.run(() => this.wf.restoreFile(f.name, text)));
      }
    });
    wf.subscribe((s) => this.render(s));
  }

  private async run(fn: () => Promise<void> | void): Promise<void> {
    try {
      await fn();
    } catch (e) {
      this.opts.onError((e as Error).message);
    }
  }

  private act(action: string): Promise<void> {
    const wf = this.wf;
    switch (action) {
      case 'connect': return this.run(() => wf.connect());
      case 'disconnect': return this.run(() => wf.disconnect());
      case 'backup': return this.run(() => wf.backup());
      case 'download-backup': return this.run(() => this.downloadAll());
      case 'erase-locked': return this.run(() => wf.confirmEraseLocked());
      case 'decline-erase': return this.run(() => wf.declineEraseLocked());
      case 'confirm-other': return this.run(() => wf.confirmOtherModel());
      case 'flash': return this.run(() => wf.flash());
      case 'restore-session': return this.run(() => wf.restoreSessionBackup());
      case 'choose-again': return this.run(() => wf.chooseAgain());
      default: return Promise.resolve();
    }
  }

  private downloadAll(): void {
    const b = this.wf.state.backup;
    if (!b) return;
    for (const f of backupFiles(b)) download(f.name, f.content, f.mime);
  }

  private backupDownloads(b: Backup): Raw {
    if (b !== this.lastBackup) {
      for (const u of this.urls) URL.revokeObjectURL(u);
      this.urls = [];
      this.lastBackup = b;
      const files = backupFiles(b);
      this.backupLinks = html`<ul class="files-list">${files.map((f) => {
        const url = URL.createObjectURL(new Blob([f.content], { type: f.mime }));
        this.urls.push(url);
        const section = f.name.replace(/^.*_(\w+)\.(hex|json)$/, '$1') as keyof Backup['sections'] | 'backup';
        const sum = section !== 'backup' && b.sections[section] ? b.sections[section].sha256 : null;
        return html`<li><a href="${url}" download="${f.name}">${f.name}</a>${sum ? html`<span class="sha" title="SHA-256">SHA-256 ${sum}</span>` : ''}</li>`;
      })}</ul>`;
    }
    return this.backupLinks;
  }

  // ------------------------------------------------------------------ render

  private render(s: State): void {
    const steps = this.wf.steps();
    this.root.innerHTML = html`
      <ol class="steps">${STEPS.map((id) => html`<li class="step ${steps[id]}" ${steps[id] === 'active' ? html`aria-current="step"` : ''}>
        <span class="step-title">${STEP_TITLE[id]}</span><span class="visually-hidden">(${steps[id]})</span></li>`)}</ol>
      <div class="panel">
        ${s.notice ? html`<p class="notice warn" role="alert">${s.notice}</p>` : ''}
        ${this.body(s)}
      </div>`.html;
  }

  private body(s: State): Raw {
    const p = s.phase;
    if (!this.opts.serialSupported) {
      return html`<h3>Flashing needs Chrome, Edge or another Chromium browser</h3>
        <p>This browser has no Web Serial, so it cannot talk to the light. The catalog below works in any browser: download a hex there and flash it with avrdude.</p>`;
    }
    switch (p.name) {
      case 'disconnected':
        return html`<h3>Connect the light</h3>
          <p>Plug in the UPDI adapter and place it on the light's programming pads. Keep a battery in the light. ${HELP_LINK}</p>
          <p class="actions"><button type="button" class="primary" data-action="connect">Choose serial port and connect</button></p>`;
      case 'connecting':
        return html`<h3>Connecting…</h3><p>Choose the adapter's serial port in the browser dialog.</p>`;
      case 'no-device':
        return html`<h3>No light found</h3><p>${p.error}</p><p>Likely causes:</p>
          <ul>${NO_DEVICE_CAUSES.map((c) => html`<li>${c}</li>`)}</ul>
          <p>${HELP_LINK}</p>
          <p class="actions"><button type="button" class="primary" data-action="connect">Try again</button></p>`;
      case 'unsupported':
        return html`<h3>This chip is not supported</h3>
          <p>Signature <span class="num">${p.signature}</span>${p.deviceName ? html` (${p.deviceName})` : ''} does not belong to any light in the catalog. Nothing will be written.</p>
          <p class="actions"><button type="button" data-action="disconnect">Disconnect</button></p>`;
      case 'locked':
        return html`<h3>The light is locked</h3>
          <p>Its lock bits prevent reading memory (${p.family}, NVM P:${p.nvm}), so <strong>no backup can be made</strong>.
          Unlocking erases flash and EEPROM. After that you choose the model by hand and flash it.</p>
          <p class="actions"><button type="button" class="danger" data-action="erase-locked">Erase flash and EEPROM without backup</button>
          <button type="button" data-action="decline-erase">Leave the light unchanged</button>
          <button type="button" data-action="disconnect">Disconnect</button></p>`;
      case 'erasing':
        return html`<h3>Erasing…</h3><p>Do not remove the adapter.</p>`;
      case 'connected':
        return html`${this.deviceLine(s)}<h3>Back up the light</h3>
          <p>The page reads flash, EEPROM, fuses and user row and offers them as files. Flashing is enabled once the backup is complete.</p>
          <p class="actions"><button type="button" class="primary" data-action="backup">Read backup</button></p>`;
      case 'backing-up':
        return html`${this.deviceLine(s)}<h3>Reading backup…</h3>${progressBar(`Reading ${p.section}`, p.progress.done, p.progress.total)}`;
      case 'backup-failed':
        return html`${this.deviceLine(s)}<h3>Backup failed</h3><p>${p.error}</p>
          <p>No backup was saved. Check the adapter contact, then try again.</p>
          <p class="actions"><button type="button" class="primary" data-action="backup">Read backup again</button>
          <button type="button" data-action="connect">Reconnect</button></p>`;
      case 'flashing':
        return html`${this.deviceLine(s)}<h3>${p.target.kind === 'update' ? `Flashing ${entryLabel(p.target.entry)}` : 'Restoring backup'}…</h3>
          <p>Do not remove the adapter.</p>${this.stageBar(p)}`;
      case 'verified':
        return html`${this.deviceLine(s)}${this.result(s)}${this.backupBlock(s)}${this.restoreBlock(s)}`;
      case 'ready':
      case 'failed':
        return html`${this.deviceLine(s)}${this.result(s)}${this.backupBlock(s)}${this.offer(s)}${this.flashBlock(s)}${this.restoreBlock(s)}`;
    }
  }

  private stageBar(p: Extract<Phase, { name: 'flashing' }>): Raw {
    const names = { erase: 'Chip erase', write: 'Writing', verify: 'Verifying', fuses: 'Checking fuses' };
    return progressBar(names[p.stage], p.progress.done, p.progress.total);
  }

  private deviceLine(s: State): Raw {
    if (!s.device) return html``;
    return html`<p class="device">Connected: <strong>${s.device.mcu}</strong> <span class="muted">signature ${s.device.signature}</span>
      ${isExperimentalMcu(s.device.mcu) ? html`<span class="tag exp">experimental</span>` : ''}
      <button type="button" class="link-btn" data-action="disconnect">Disconnect</button></p>`;
  }

  private backupBlock(s: State): Raw {
    if (s.lockedPath) {
      return html`<section class="block"><h3>Back up</h3><p>Skipped: the light was locked and has been erased.</p></section>`;
    }
    if (!s.backup) return html``;
    return html`<section class="block"><h3>Backup</h3>
      <p>Save these files before flashing. The flash file can be restored with this page or avrdude; compare the checksums with a later read.</p>
      ${this.backupDownloads(s.backup)}
      <p class="actions"><button type="button" data-action="download-backup">Save all backup files</button></p></section>`;
  }

  private identificationText(id: Identification | null, s: State): Raw {
    const rel = s.manifest?.tag ?? '';
    if (!id) return html``;
    const dev = (v: { isDevBuild: boolean; devSuffix?: string }) => (v.isDevBuild ? html` <span class="tag">development build ${v.devSuffix}</span>` : '');
    switch (id.kind) {
      case 'identified':
        return html`<div class="ident">${blinkReadout(id.version.modelNumber)}
          <p><strong>${entryLabel(id.entry)}</strong>, installed build ${id.version.buildDate}${dev(id.version)}</p>
          ${id.status === 'update'
            ? html`<p class="ok-line">Update available: ${id.version.buildDate} → ${rel} (${s.manifest?.releaseDate})</p>`
            : html`<p class="ok-line">Up to date with ${rel}. You can still reflash the same hex.</p>`}</div>`;
      case 'not-in-release':
        return html`<div class="ident">${blinkReadout(id.version.modelNumber)}
          <p>Installed: model <span class="num">${id.version.modelNumber}</span>, build ${id.version.buildDate}${dev(id.version)}.</p>
          <p class="warn-line">Release ${rel} has no hex for model ${id.version.modelNumber}. No update is offered. Try another release, or choose a model by hand.</p></div>`;
      case 'not-flashable':
        return html`<div class="ident">${blinkReadout(id.version.modelNumber)}
          <p class="warn-line">${entryLabel(id.entry)} in ${rel} is not offered for browser flashing (its embedded model number did not match MODELS).</p></div>`;
      case 'manual': {
        let why: Raw | string;
        if (id.reason === 'mcu-mismatch') {
          why = html`The flash says model <span class="num">${id.version.modelNumber}</span>, but the catalog lists it for ${id.catalogMcu}, not ${s.device?.mcu}. The identification was rejected.`;
        } else if (id.reason === 'ambiguous') {
          why = html`Several version strings were found: ${id.candidates.map((c, i) => html`${i ? ', ' : ''}<span class="num">${c.raw}</span>`)}. The page does not guess.`;
        } else {
          why = 'No Anduril version string was found in the flash (older Anduril or other firmware).';
        }
        return html`<div class="ident"><p class="warn-line">The firmware could not be identified. ${why}</p></div>`;
      }
    }
  }

  private offer(s: State): Raw {
    if (!s.device) return html``;
    const choices = this.wf.choices();
    const other = this.wf.otherModelPending();
    const needsManual = !s.identification || s.identification.kind !== 'identified';
    return html`<section class="block"><h3>Firmware</h3>
      ${this.identificationText(s.identification, s)}
      ${needsManual ? html`<p class="hint">To read the model number from the light: from Off, click the button 15 or more times. The light blinks its model number, then the build date. Each digit is a group of blinks; 0 is one short blink.</p>` : ''}
      <label class="field">${needsManual ? 'Choose the model' : 'Flash a different model instead'} (only ${s.device.mcu} models are listed)
        <select id="manual-select">
          <option value="">${needsManual ? '— choose —' : '— keep the identified model —'}</option>
          ${choices.map((e) => html`<option value="${e.file}" ${s.selected?.file === e.file ? 'selected' : ''}>${entryLabel(e)}</option>`)}
        </select></label>
      ${other && !s.otherModelConfirmed ? html`<div class="confirm warn" role="alert">
        <p>The light identified itself as model <span class="num">${other.identified}</span>, but you chose <span class="num">${other.selected}</span>. Flashing firmware for another light can make it misbehave or not turn on.</p>
        <p class="actions"><button type="button" class="danger" data-action="confirm-other">Flash ${other.selected} instead of ${other.identified}</button></p></div>` : ''}
      ${other && s.otherModelConfirmed ? html`<p class="warn-line">Confirmed: flashing ${other.selected} instead of ${other.identified}.</p>` : ''}
    </section>`;
  }

  private flashBlock(s: State): Raw {
    const blocker = this.wf.flashBlocker();
    const sel = s.selected;
    return html`<section class="block"><h3>Flash</h3>
      <p class="notice">Flashing starts with a chip erase. The light's settings (EEPROM) are reset to the firmware defaults and are not restored from the backup, because the settings layout can change between versions. Fuses are not changed.</p>
      ${sel && isExperimentalMcu(sel.mcu) ? html`<p class="warn-line"><span class="tag exp">experimental</span> Flashing ${sel.mcu} with this page has not yet been confirmed on real hardware. Keep your backup.</p>` : ''}
      <p class="actions"><button type="button" class="primary" data-action="flash" ${blocker ? 'disabled' : ''}>${sel ? `Flash ${entryLabel(sel)}` : 'Flash'}</button></p>
      ${blocker ? html`<p class="muted">${blocker}</p>` : ''}</section>`;
  }

  private restoreBlock(s: State): Raw {
    if (!s.backup && !s.lockedPath) return html``;
    return html`<details class="block"><summary>Restore a saved flash backup</summary>
      <p>Choose a <code>…_flash.hex</code> file saved by this page. Only backups for ${s.device?.mcu} are accepted.</p>
      <input type="file" id="restore-file" accept=".hex"></details>`;
  }

  private result(s: State): Raw {
    const p = s.phase;
    if (p.name === 'verified') {
      const what = p.target.kind === 'update' ? `${entryLabel(p.target.entry)} from ${p.target.release}` : `the backup (${p.target.label})`;
      return html`<div class="result ok" role="status"><h3>Done: flashed and verified</h3>
        <p>The light now runs ${what}. The flash was read back and matches.</p>
        <p>${p.fusesUnchanged === true ? 'Fuses are unchanged.' : p.fusesUnchanged === false ? html`<strong>Fuses differ from the backup.</strong> The page never writes fuses; compare the fuse backup with avrdude.` : 'Fuses were not compared (no backup of this light).'}</p>
        <p>Settings are reset to defaults.</p>
        <p class="actions"><button type="button" data-action="choose-again">Flash something else</button>
        <button type="button" data-action="disconnect">Disconnect</button></p></div>`;
    }
    if (p.name === 'failed') {
      return html`<div class="result bad" role="alert"><h3>${p.kind === 'verify' ? 'Verify failed' : 'Flashing was interrupted'}</h3>
        <p>${p.error}</p>
        <p>The light can still be reached over UPDI. ${p.kind === 'connection' ? 'Reconnect, then flash again or restore the backup.' : 'Flash again or restore the backup.'} The backup and the chosen hex are kept.</p>
        <p class="actions">${p.kind === 'connection' ? html`<button type="button" class="primary" data-action="connect">Reconnect</button>` : ''}
        <button type="button" data-action="flash">Flash again</button>
        ${s.backup ? html`<button type="button" data-action="restore-session">Restore backup</button>` : ''}</p></div>`;
    }
    return html``;
  }
}
