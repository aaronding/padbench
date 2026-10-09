// The part of WebUSB padbench uses, from the spec (https://wicg.github.io/webusb/), since
// TypeScript's DOM library leaves WebUSB out: only to set up a Switch 2 Pro Controller, which sends
// nothing through WebHID until it is (switch2-usb.ts). Chromium browsers have `navigator.usb`, in
// dedicated workers too.

export interface USBDeviceFilter {
  vendorId?: number;
  productId?: number;
}

export type USBDirection = 'in' | 'out';
export type USBEndpointType = 'bulk' | 'interrupt' | 'isochronous';
export type USBTransferStatus = 'ok' | 'stall' | 'babble';

export interface USBEndpoint {
  readonly endpointNumber: number;
  readonly direction: USBDirection;
  readonly type: USBEndpointType;
  readonly packetSize: number;
}

export interface USBAlternateInterface {
  readonly alternateSetting: number;
  readonly interfaceClass: number;
  readonly endpoints: readonly USBEndpoint[];
}

export interface USBInterface {
  readonly interfaceNumber: number;
  readonly alternate: USBAlternateInterface;
  readonly claimed: boolean;
}

export interface USBConfiguration {
  readonly configurationValue: number;
  readonly interfaces: readonly USBInterface[];
}

export interface USBInTransferResult {
  readonly data?: DataView;
  readonly status: USBTransferStatus;
}

export interface USBOutTransferResult {
  readonly bytesWritten: number;
  readonly status: USBTransferStatus;
}

export interface USBDevice {
  readonly vendorId: number;
  readonly productId: number;
  readonly productName?: string;
  readonly opened: boolean;
  readonly configuration: USBConfiguration | null;
  open(): Promise<void>;
  close(): Promise<void>;
  selectConfiguration(configurationValue: number): Promise<void>;
  claimInterface(interfaceNumber: number): Promise<void>;
  releaseInterface(interfaceNumber: number): Promise<void>;
  transferIn(endpointNumber: number, length: number): Promise<USBInTransferResult>;
  transferOut(endpointNumber: number, data: BufferSource): Promise<USBOutTransferResult>;
}

export interface USBConnectionEvent extends Event {
  readonly device: USBDevice;
}

export interface USB extends EventTarget {
  getDevices(): Promise<USBDevice[]>;
  requestDevice(options: { filters: USBDeviceFilter[] }): Promise<USBDevice>;
}

/** The page's WebUSB, when the browser has it. */
export function webUsb(): USB | undefined {
  if (typeof navigator === 'undefined') return undefined;
  return (navigator as Navigator & { usb?: USB }).usb ?? undefined;
}
