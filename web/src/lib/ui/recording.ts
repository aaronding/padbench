// Recordings on the screen (docs/plan.md, Recordings): saving the one the recorder made, as a file
// on the device, as a guided capture is saved, and reading the one chosen to play back. Neither
// sends anything anywhere.

import type { RecordedSource } from '$lib/input/recorded.svelte';
import type { Recorder } from '$lib/input/recorder.svelte';
import { getLocale } from '$lib/paraglide/runtime';

/** What the file picker offers: recordings are JSON lines. */
export const RECORDING_TYPES = '.jsonl,application/x-ndjson';

/** Saves the recording the recorder holds, once it has stopped, and lets it go. */
export function saveRecording(recorder: Recorder): void {
  const file = recorder.take();
  if (!file) return;
  const url = URL.createObjectURL(new Blob([file.text], { type: 'application/x-ndjson' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  link.click();
  // The download has taken what it needs once the click is handled.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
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
