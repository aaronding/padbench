// The WebHID source: reads approved controllers report by report, beside the
// Gamepad API source, in Chromium browsers only. The reading itself is HidReader's
// (hid/reader.ts), in a dedicated worker where the browser gives workers WebHID, and on the page
// where it does not. The page keeps what only it can do: the device picker, which needs a click,
// and so whether any controller is approved, which a click must know before it opens the picker;
// and WebUSB's picker, from which the reader sets up a pad that sends nothing until it is, and how
// each such setup stands, which the stage shows. See docs/plan.md, WebHID: opt-in, pad by pad, and
// The Switch 2 Pro Controller.

import { createContext } from 'svelte';
import type { DeviceId, DeviceInfo, InputSink, InputSource } from './contract';
import { isController } from './hid/decoders';
import type { OutputState, ToneSide } from './hid/formats';
import { HidReader, type Lights, type SwitchResult } from './hid/reader';
import { carryOut, deliver, type PageMessage, type Write, type WorkerMessage } from './hid/relay';
import { SWITCH_2_PRO } from './hid/switch2pro';
import { webHid, type HID, type HIDDevice, type HIDDeviceFilter } from './hid/webhid-types';
import { webUsb } from './hid/webusb-types';
import { Setups } from './setups.svelte';

/** What tells one model from another, when a device's own object cannot be compared. */
type Model = Pick<DeviceInfo, 'vendor' | 'product' | 'name'>;

/** How long a write waits for the worker's answer, in milliseconds: before its first rumble the
 * reader reads the pad's firmware report, once. */
const WRITE_ANSWER_MS = 2000;
/** How long a switch to a full report waits for it: each of its three steps may wait a second for
 * a feature report and another for the full report. */
const SWITCH_ANSWER_MS = 8000;

export class WebHidSource implements InputSource {
  readonly kind = 'webhid';

  #hid: HID | undefined;
  #sink: InputSink | undefined;
  #worker: Worker | undefined;
  #reader: HidReader | undefined;
  #stopped = false;
  /** The devices the worker has delivered and not yet disconnected, so that a worker that dies
   * or is stopped leaves none behind, with the model each one is. */
  readonly #fromWorker = new Map<DeviceId, Model>();
  /** One past the highest device number delivered, so a reader started later, in a new worker
   * or on the page, never reuses an id. */
  #nextId = 0;
  /**
   * The models of the devices the worker has forgotten since it started. Chrome clears a forgotten
   * device's state only for the page's own objects, when its picker returns the device again, and
   * a worker keeps its objects, so a device approved again after a forget needs a new worker. The
   * page cannot tell which of its objects is the worker's, so it goes by model.
   */
  #forgotten: Model[] = [];
  /** Set while a worker the page started in place of another has not said it is live, so the
   * source, live all along to the page, does not show as starting again. */
  #replacing = false;
  /** Writes and switches waiting for the worker's answer, by the number each was sent with. */
  readonly #writes = new Map<number, (ok: boolean) => void>();
  readonly #switches = new Map<number, (result: SwitchResult) => void>();
  #nextReq = 0;
  /** How many controllers the browser lists as approved, as the page last asked. */
  #approved = 0;
  /** How the setup through WebUSB of each pad that needs one stands, as the reader says. */
  readonly setups = new Setups();

  /** Whether the user has approved any controller for WebHID, as far as the page knows:
   * kept up to date as approvals change, since a click that may open the picker cannot wait to
   * ask. */
  get approved(): boolean {
    return this.#approved > 0;
  }

  start(sink: InputSink): void {
    this.#sink = sink;
    this.#hid = webHid();
    if (!this.#hid) {
      sink.status('webhid', 'unavailable');
      return;
    }
    void this.#countApproved();
    // Chrome forgets some devices' approval when they are unplugged.
    this.#hid.addEventListener('disconnect', this.#onDisconnect);
    this.#startWorker();
  }

  readonly #onDisconnect = () => void this.#countApproved();

  /** Asks the browser how many controllers are approved. */
  async #countApproved(): Promise<void> {
    try {
      this.#approved = (await this.#hid!.getDevices()).filter(isController).length;
    } catch {
      // A permissions policy can forbid WebHID: nothing is approved, then.
      this.#approved = 0;
    }
  }

  #startWorker(): void {
    let worker: Worker;
    try {
      worker = new Worker(new URL('./hid/worker.ts', import.meta.url), { type: 'module' });
    } catch {
      this.#readHere();
      return;
    }
    this.#worker = worker;
    this.#forgotten = [];
    worker.onmessage = ({ data }: MessageEvent<WorkerMessage>) => {
      if (data.kind === 'no_webhid') return this.#fallBack();
      if (data.kind === 'wrote') return this.#writes.get(data.req)?.(data.ok);
      if (data.kind === 'switched') return this.#switches.get(data.req)?.(data.result);
      if (data.kind === 'forgotten') return void this.#countApproved();
      if (data.kind === 'setup') return this.setups.set(data.device, data.state);
      if (data.kind === 'status' && this.#replacing) {
        if (data.status === 'starting') return;
        this.#replacing = false;
      }
      if (data.kind === 'connected') {
        const { id, vendor, product, name } = data.device;
        this.#fromWorker.set(id, { vendor, product, name });
        this.#nextId = Math.max(this.#nextId, idNumber(id) + 1);
      }
      if (data.kind === 'disconnected') this.#fromWorker.delete(data.device);
      deliver(data, this.#sink!);
    };
    // The worker failed to load, or failed later: the page reads instead.
    worker.onerror = () => this.#fallBack();
    this.#post({ kind: 'start', timeOrigin: performance.timeOrigin, firstId: this.#nextId });
  }

  stop(): void {
    if (this.#stopped) return;
    this.#stopped = true;
    this.#hid?.removeEventListener('disconnect', this.#onDisconnect);
    this.#endWorker(true);
    void this.#reader?.stop();
  }

  /**
   * Opens the browser's device picker, which lists what `filters` allow, and reads whatever the
   * user approves. Call it straight from a click, before anything is awaited: the browser shows
   * the picker only while it is handling one. Resolves with how many devices were approved, once
   * `approved` says so.
   */
  async request(filters: HIDDeviceFilter[]): Promise<number> {
    if (!this.#hid || this.#stopped) return 0;
    const devices = await this.#hid.requestDevice({ filters });
    await this.#countApproved();
    if (devices.length === 0 || this.#stopped) return devices.length;
    const forgotten = this.#forgotten.length > 0 && devices.some((d) => this.#wasForgotten(d));
    if (this.#worker && forgotten) {
      // The worker could not open a device it forgot, even approved again (see #forgotten).
      this.#endWorker();
      this.#replacing = true;
      this.#startWorker();
    } else {
      this.#command({ kind: 'rescan' });
    }
    return devices.length;
  }

  /**
   * Opens WebUSB's picker for the pads that send nothing until they are set up through it, and
   * once the user approves one, has the reader set up every pad waiting for it. Call it straight
   * from a click, as `request`. Resolves with whether the picker approved a pad.
   */
  async setUp(): Promise<boolean> {
    const usb = webUsb();
    if (!usb || this.#stopped) return false;
    try {
      await usb.requestDevice({ filters: [SWITCH_2_PRO] });
    } catch {
      // Cancelled, which approves nothing.
      return false;
    }
    this.setUpAgain();
    return true;
  }

  /** Has the reader set up again the pads waiting for a setup, through the pads WebUSB has
   * approved, with no picker: as the player asks once one failed or brought no report. */
  setUpAgain(): void {
    if (!this.#stopped) this.#command({ kind: 'set-up' });
  }

  /** Stops reading a device through WebHID, and forgets the user's approval for it. The worker
   * says when it has, and the page's reader once its promise settles, so `approved` follows. */
  forget(device: DeviceId): void {
    const model = this.#fromWorker.get(device);
    if (this.#worker && model) this.#forgotten.push(model);
    if (this.#worker) return this.#post({ kind: 'forget', device });
    void this.#reader?.forget(device).then(() => this.#countApproved());
  }

  /** Whether a device the picker returned is of a model the worker has forgotten. */
  #wasForgotten(device: HIDDevice): boolean {
    const name = device.productName.trim() || undefined;
    return this.#forgotten.some(
      (model) =>
        model.vendor === device.vendorId &&
        model.product === device.productId &&
        model.name === name
    );
  }

  /**
   * Switches a Bluetooth Sony pad in its reduced mode to its full report, until it is powered
   * off; only after the user has read the warning and asked. Resolves with whether the full report
   * came, and after which step (see HidReader.enhance), or that it did not when no answer came in
   * time.
   */
  enhance(device: DeviceId): Promise<SwitchResult> {
    if (!this.#worker) {
      return this.#reader ? this.#reader.enhance(device) : Promise.resolve({ full: false });
    }
    const req = this.#nextReq++;
    return new Promise((resolve) => {
      const done = (result: SwitchResult) => {
        clearTimeout(timer);
        this.#switches.delete(req);
        resolve(result);
      };
      const timer = setTimeout(() => done({ full: false }), SWITCH_ANSWER_MS);
      this.#switches.set(req, done);
      this.#post({ kind: 'enhance', req, device });
    });
  }

  /**
   * Rumbles a pad WebHID reads, both motors from 0 to 1, for `durationMs`, which the reader
   * ends itself. Resolves with whether the pad took it: false for a pad the reader cannot rumble,
   * or when no answer came in time. A pad whose `capabilities.rumble` is `after_switch` is
   * switched to its full report by it, so only after the user has read the warning and asked.
   */
  rumble(device: DeviceId, strong: number, weak: number, durationMs: number): Promise<boolean> {
    return this.#write({ kind: 'rumble', device, strong, weak, durationMs });
  }

  /**
   * Sets a pad's light bar, red, green and blue from 0 to 255, its player lights, a bit each from
   * the left, with those that flash on a pad that flashes them, and its Home ring, a brightness
   * from 0 to 15, each where given and the pad has it, until set again, the reader letting the pad
   * go included. Resolves as `rumble` does, and switches a pad as it does.
   */
  setLights(device: DeviceId, lights: Lights): Promise<boolean> {
    return this.#write({ kind: 'lights', device, ...lights });
  }

  /**
   * Plays a tone on a pad's actuators, `side` at `hz` and `amplitude` thousandths of the most, the
   * other at rest, for `durationMs`, which the reader ends itself; an amplitude of 0 stops it.
   * Resolves as `rumble` does.
   */
  tone(
    device: DeviceId,
    side: ToneSide,
    hz: number,
    amplitude: number,
    durationMs: number
  ): Promise<boolean> {
    return this.#write({ kind: 'tone', device, side, hz, amplitude, durationMs });
  }

  /**
   * Hands a DualSense's actuators back from its rumble to its audio, over USB, before a tone its
   * audio plays (docs/plan.md, The DualSense's haptics), where a rumble gave them to it. Resolves
   * as `rumble` does.
   */
  handBack(device: DeviceId): Promise<boolean> {
    return this.#write({ kind: 'hand-back', device });
  }

  /**
   * Sets the effect on a pad's left trigger, its right, or both, each its eleven bytes
   * (model/trigger-effects.ts), until set again; the reader sets them off when it lets the pad go.
   * Resolves as `rumble` does, and switches a pad as it does.
   */
  setTriggers(device: DeviceId, effects: Pick<OutputState, 'left' | 'right'>): Promise<boolean> {
    return this.#write({ kind: 'triggers', device, ...effects });
  }

  /** Asks the reader for a write, in the worker or on the page, and resolves with its answer. */
  #write(write: Write): Promise<boolean> {
    if (!this.#worker) return this.#reader ? carryOut(this.#reader, write) : Promise.resolve(false);
    const req = this.#nextReq++;
    return new Promise((resolve) => {
      const done = (ok: boolean) => {
        clearTimeout(timer);
        this.#writes.delete(req);
        resolve(ok);
      };
      const timer = setTimeout(() => done(false), WRITE_ANSWER_MS);
      this.#writes.set(req, done);
      this.#post({ ...write, req });
    });
  }

  #command(
    message: Exclude<PageMessage, { kind: 'start' | 'forget' | 'enhance' | Write['kind'] }>
  ): void {
    if (this.#worker) return this.#post(message);
    switch (message.kind) {
      case 'rescan':
        return this.#reader?.rescan();
      case 'set-up':
        return this.#reader?.setUp();
      case 'stop':
        return void this.#reader?.stop();
    }
  }

  #post(message: PageMessage): void {
    this.#worker?.postMessage(message);
  }

  #fallBack(): void {
    if (!this.#worker) return;
    this.#endWorker();
    if (!this.#stopped) this.#readHere();
  }

  /** Ends the worker, and disconnects every device it had delivered. `drain` lets it stop its
   * pads first, the stop of any rumble among them, and end itself. */
  #endWorker(drain = false): void {
    const worker = this.#worker;
    if (!worker) return;
    this.#worker = undefined;
    worker.onmessage = null;
    worker.onerror = null;
    if (drain) worker.postMessage({ kind: 'stop' } satisfies PageMessage);
    else worker.terminate();
    const t = Math.round(performance.now() * 1000);
    for (const id of this.#fromWorker.keys()) this.#sink?.disconnected(id, t);
    this.#fromWorker.clear();
    this.setups.clear();
  }

  #readHere(): void {
    this.#reader = new HidReader(this.#hid!, this.#sink!, {
      firstId: this.#nextId,
      usb: webUsb(),
      onSetup: (device, state) => this.setups.set(device, state)
    });
    this.#reader.start();
  }
}

/** The number in a device id, `webhid:<n>`. */
function idNumber(id: DeviceId): number {
  return Number(id.slice(id.indexOf(':') + 1));
}

/** The root layout makes the WebHID source and the pages' picker buttons reach it from here. */
export const [getWebHid, setWebHid] = createContext<WebHidSource>();
