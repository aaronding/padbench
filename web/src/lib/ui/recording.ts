// Recordings on the screen (docs/plan.md, Recordings): saving the one the recorder made, as a file
// on the device, as a guided capture is saved, or handing it to the system's share sheet, and
// reading the one chosen to play back. None of them sends anything anywhere itself.

import type { RecordedSource } from '$lib/input/recorded.svelte';
import type { Recorder, RecordingFile } from '$lib/input/recorder.svelte';
import { getLocale } from '$lib/paraglide/runtime';

/** What the file picker offers: recordings are JSON lines, and come back as text where they were
 * shared as text (see shareable). */
export const RECORDING_TYPES = '.jsonl,application/x-ndjson,.txt,text/plain';

/** Saves the recording the recorder holds, once it has stopped, and lets it go. */
export function saveRecording(recorder: Recorder): void {
  const file = recorder.take();
  if (file) saveFile(file);
}

/** Saves a recording as a file on the device. */
export function saveFile(file: RecordingFile): void {
  const url = URL.createObjectURL(new Blob([file.text], { type: 'application/x-ndjson' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  link.click();
  // The download has taken what it needs once the click is handled.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * A recording as a file the browser's share sheet takes, or none where it shares no files. Browsers
 * share only some kinds of file: Chrome shares text but not JSON lines, so where a `.jsonl` cannot
 * be shared, the same lines go as a `.txt`, which Open recording opens as well.
 */
export function shareable(file: RecordingFile): File | undefined {
  if (typeof navigator.canShare !== 'function') return undefined;
  const kinds = [
    [file.name, 'application/x-ndjson'],
    [file.name.replace(/\.jsonl$/, '.txt'), 'text/plain']
  ] as const;
  for (const [name, type] of kinds) {
    const shared = new File([file.text], name, { type });
    if (navigator.canShare({ files: [shared] })) return shared;
  }
  return undefined;
}

/** Hands a recording to the system's share sheet, and says whether it went: the person may close
 * the sheet without choosing anywhere. Called from a click, as the browser asks. */
export async function shareFile(file: File): Promise<boolean> {
  try {
    await navigator.share({ files: [file] });
    return true;
  } catch {
    return false;
  }
}

/** Plays the file chosen in a file input, read in the page, and clears the input, so the same
 * file can be chosen again. */
export async function playChosen(input: HTMLInputElement, recorded: RecordedSource): Promise<void> {
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  recorded.open(await file.text(), file.name);
}

/** A length of time as minutes and seconds, "1:05", for a recording's. */
export function clock(us: number): string {
  const seconds = Math.max(0, Math.floor(us / 1_000_000));
  const two = new Intl.NumberFormat(getLocale(), { minimumIntegerDigits: 2 });
  const one = new Intl.NumberFormat(getLocale());
  return `${one.format(Math.floor(seconds / 60))}:${two.format(seconds % 60)}`;
}
