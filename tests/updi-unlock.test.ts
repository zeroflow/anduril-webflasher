import { describe, expect, it } from 'vitest';
import { UpdiApplication } from '../vendor/webupdi/serialupdi/application';
import * as c from '../vendor/webupdi/serialupdi/constants';

/**
 * Register model of an unlocked AVR DD during a chip erase by key, as logged on an
 * Emisar DA1K (avr32dd20) on 2026-12-07: LOCKSTATUS is already 0, while
 * KEY_STATUS.CHIPERASE stays set for ~60 ms after the reset is released.
 */
class FakeAsi {
  keyWritten = false;
  resetHeld = false;
  /** KEY_STATUS reads after reset release until the erase is done. */
  eraseReadsLeft: number;
  eraseStarted = false;

  constructor(eraseReads: number) {
    this.eraseReadsLeft = eraseReads;
  }

  get eraseDone(): boolean {
    return this.eraseStarted && this.eraseReadsLeft <= 0;
  }

  async writeKey(_size: number, key: string | Uint8Array): Promise<void> {
    if (key === c.UPDI_KEY_CHIPERASE) this.keyWritten = true;
  }

  async readCs(reg: number): Promise<number> {
    if (reg === c.UPDI_ASI_KEY_STATUS) {
      if (!this.keyWritten || this.eraseDone) return 0x00;
      if (this.eraseStarted) this.eraseReadsLeft--;
      return 1 << c.UPDI_ASI_KEY_STATUS_CHIPERASE;
    }
    if (reg === c.UPDI_ASI_SYS_STATUS) return 0x00; // not locked, not in NVMPROG while erasing
    return 0x00;
  }

  async writeCs(reg: number, value: number): Promise<void> {
    if (reg !== c.UPDI_ASI_RESET_REQ) return;
    if (value === c.UPDI_RESET_REQ_VALUE) this.resetHeld = true;
    else if (this.resetHeld) {
      this.resetHeld = false;
      if (this.keyWritten) this.eraseStarted = true;
    }
  }
}

function appWith(asi: FakeAsi): UpdiApplication {
  // A port whose open() never settles keeps UpdiPhysical's background init idle.
  const port = { open: () => new Promise<void>(() => {}) } as unknown as SerialPort;
  const app = new UpdiApplication(port, 115200);
  (app as unknown as { readwrite: FakeAsi }).readwrite = asi;
  return app;
}

describe('UpdiApplication.unlock (chip erase by key)', () => {
  it('returns only after the chip erase has finished on an unlocked part', async () => {
    const asi = new FakeAsi(8);
    await appWith(asi).unlock();
    expect(asi.eraseDone).toBe(true);
  });

  it('fails when the erase does not finish in time', async () => {
    const asi = new FakeAsi(Number.POSITIVE_INFINITY);
    await expect(appWith(asi).unlock()).rejects.toThrow(/chip erase/i);
  });
});
