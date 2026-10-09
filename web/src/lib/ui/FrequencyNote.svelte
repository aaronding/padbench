<!--
  Why a DualSense plays no frequencies in the motor test, where it plays none (docs/plan.md, The
  DualSense's haptics), said once for the pad, under its cards or in the phone's panel: over
  Bluetooth, that they need its cable; through the engine over USB, how to set its speakers to
  Quadraphonic. Through WebHID over USB, the browser plays them through Web Audio once it has found
  the pad's output, so before it has, why it will ask for the microphone, with the button that
  asks; then what came of it, with the button that looks again where looking again can help, as
  after the pad's speakers are set to Quadraphonic. Where a known issue says its frequencies don't
  play here (known-issues.ts), as in the Windows app, the issue is said instead, with a link to it
  in Help.
-->
<script lang="ts">
  import type { Controller } from '$lib/input/controllers.svelte';
  import type { HapticAudioState } from '$lib/input/haptic-audio.svelte';
  import { frequencyHint } from '$lib/input/haptics';
  import { m } from '$lib/paraglide/messages.js';
  import IssueNote from './IssueNote.svelte';
  import { issuesOf } from './known-issues';
  import { getPadWrites } from './pad-writes.svelte';
  import { getScreen } from './screen/screen-state.svelte';

  let { controller }: { controller: Controller } = $props();

  const writes = getPadWrites();
  const screen = getScreen();
  const info = $derived(controller.info);
  /** Whether a known issue says the pad's frequencies don't play here, whatever the source says. */
  const known = $derived(issuesOf(info, screen.recognise(info), 'frequencies').length > 0);

  /** What it says: the reason Bluetooth or the engine gives, the browser's offer to find the pad's
   * output, or where finding it stands. */
  type Note = 'cable' | 'quadraphonic' | 'ask' | Exclude<HapticAudioState, 'unasked' | 'found'>;
  const note = $derived.by((): Note | undefined => {
    if (writes.motors(info).tones) return undefined;
    const hint = frequencyHint(info, false);
    if (hint) return hint;
    const audio = writes.audio;
    if (!audio || !writes.hearsAudio(info)) return undefined;
    const state = audio.stateOf(info.id);
    return state === 'unasked' ? 'ask' : state === 'found' ? undefined : state;
  });

  const TEXT: Record<Note, () => string> = {
    cable: m.motors_need_cable,
    quadraphonic: m.motors_need_quadraphonic,
    stereo: m.motors_need_quadraphonic,
    ask: m.motors_audio_ask,
    asking: m.motors_audio_asking,
    denied: m.motors_audio_denied,
    missing: m.motors_audio_missing,
    several: m.motors_audio_several
  };

  /** Its button: Find its audio the first time, and Look again where that can help. */
  const action = $derived(
    note === 'ask'
      ? m.motors_audio_find()
      : note === 'denied' || note === 'missing' || note === 'several' || note === 'stereo'
        ? m.motors_audio_again()
        : undefined
  );

  function find(): void {
    void writes.audio?.find(info.id);
  }
</script>

{#if known}
  <IssueNote {controller} affects="frequencies" />
{:else if note}
  <div class="motor-hint" data-motor-hint={note}>
    <p>{TEXT[note]()}</p>
    {#if action}
      <button type="button" onclick={find}>{action}</button>
    {/if}
  </div>
{/if}

<style>
  @layer components {
    .motor-hint {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px 10px;
      font-size: 12px;
      color: var(--text-muted);
    }

    p {
      flex: 1 1 24ch;
      margin: 0;
    }

    button {
      min-block-size: 28px;
      padding-inline: 10px;
      font-size: 12px;
    }
  }
</style>
