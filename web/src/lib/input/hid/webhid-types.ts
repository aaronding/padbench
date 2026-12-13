// The part of WebHID padbench uses, from the spec (https://wicg.github.io/webhid/), since
// TypeScript's DOM library leaves WebHID out. Only Chromium browsers have `navigator.hid`.

export interface HIDDeviceFilter {
  vendorId?: number;
  productId?: number;
  usagePage?: number;
  usage?: number;
}

/** A report's main item. Chromium gives `usages` for an item whose usages are listed, and
 * `usageMinimum` and `usageMaximum` for one that gives a range, as extended usages: the usage
 * page in the high 16 bits. */
export interface HIDReportItem {
  reportSize?: number;
  reportCount?: number;
  usages?: number[];
  usageMinimum?: number;
  usageMaximum?: number;
  logicalMinimum?: number;
  logicalMaximum?: number;
  isConstant?: boolean;
  isArray?: boolean;
  isAbsolute?: boolean;
  hasNull?: boolean;
}

export interface HIDReportInfo {
  reportId?: number;
  items?: HIDReportItem[];
}

/** A collection. Chromium gives each collection's reports every item of its child collections
 * too, in descriptor order (services/device/hid/hid_collection.cc), so a top-level collection's
 * reports are whole by themselves. */
export interface HIDCollectionInfo {
  usagePage?: number;
  usage?: number;
  children?: HIDCollectionInfo[];
  inputReports?: HIDReportInfo[];
  outputReports?: HIDReportInfo[];
  featureReports?: HIDReportInfo[];
}

export interface HIDInputReportEvent extends Event {
  readonly device: HIDDevice;
  readonly reportId: number;
  readonly data: DataView;
}

export interface HIDDevice extends EventTarget {
  readonly opened: boolean;
  readonly vendorId: number;
  readonly productId: number;
  readonly productName: string;
  readonly collections: HIDCollectionInfo[];
  open(): Promise<void>;
  close(): Promise<void>;
  forget(): Promise<void>;
  receiveFeatureReport(reportId: number): Promise<DataView>;
  sendReport(reportId: number, data: BufferSource): Promise<void>;
  sendFeatureReport(reportId: number, data: BufferSource): Promise<void>;
}

export interface HIDConnectionEvent extends Event {
  readonly device: HIDDevice;
}

export interface HID extends EventTarget {
  getDevices(): Promise<HIDDevice[]>;
  requestDevice(options: { filters: HIDDeviceFilter[] }): Promise<HIDDevice[]>;
}

/** The page's WebHID, when the browser has it. */
export function webHid(): HID | undefined {
  if (typeof navigator === 'undefined') return undefined;
  return (navigator as Navigator & { hid?: HID }).hid ?? undefined;
}
