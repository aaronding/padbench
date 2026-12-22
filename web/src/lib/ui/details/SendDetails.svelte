<!--
  Help improve (docs/plan.md, Sending a pad's details), shown in the Raw panel for unmapped or
  guessed pads (or once a check has finished): Check every control opens the check's guide
  (CheckDialog.svelte), which maps the controls and sends the result and details to padbench.com
  automatically. Once a check is over, what it found stays here, with its upload status and its
  recording to share or save.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { getNamedControls } from '$lib/input/control-map';
  import { getControllers, type Controller } from '$lib/input/controllers.svelte';
  import { getRecorder } from '$lib/input/recorder.svelte';
  import { sendCheck } from '$lib/input/seen-checks';
  import { m } from '$lib/paraglide/messages.js';
  import { settleCheck, stepName, viewOf } from '../check';
  import { openDialog } from '../dialogs/dialogs';
  import { getPadNames } from '../pad-names.svelte';
  import { getPadWrites } from '../pad-writes.svelte';
  import { saveFile, shareFile, shareable } from '../recording';
  import { getScreen } from '../screen/screen-state.svelte';
  import { detailsText } from './copy-details';

  let { controller }: { controller: Controller } = $props();

  const controllers = getControllers();
  const screen = getScreen();
  const writes = getPadWrites();
  const recorder = getRecorder();
  const names = getPadNames();
  const named = getNamedControls();
  const id = $props.id();
  const info = $derived(controller.info);
  const drawn = $derived(screen.drawn(info));

  const now = $derived.by(() => {
    void controller.version;
    return viewOf(controller.check);
  });

  // The check's end, however it came, as its guide sees to it while open.
  $effect(() => {
    void now;
    void recorder.recording;
    untrack(() =>
      settleCheck(controller, recorder, names, {
        declared: named.source(controller.info.id),
        describe: () => detailsText(controller, controllers, screen, writes),
        send: controllers.report ? sendCheck : undefined
      })
    );
  });

  /** Why no check can start now: a recording is being made, or waits to be saved, of another pad,
   * or of this one from its Raw tab; this pad's own check under way says nothing here. */
  const busy = $derived.by(() => {
    const recording = recorder.recording;
    if (info.recording || !recording) return undefined;
    if (recording.device !== info.id) return m.check_busy();
    return now && !now.over ? undefined : m.check_busy_self();
  });

  /** The recording as the share sheet takes it, where the browser shares files at all. */
  const toShare = $derived(now?.file && shareable(now.file));

  const skippedNames = $derived(now?.skipped.map((step) => stepName(step, drawn)).join(', '));
  const absentNames = $derived(now?.absent.map((step) => stepName(step, drawn)).join(', '));
</script>

<section aria-labelledby="{id}-title" data-send>
  <h3 id="{id}-title">{m.send_title()}</h3>
  <p class="about">{controllers.report ? m.send_about_sent() : m.send_about()}</p>
  <div class="row">
    <button
      type="button"
      aria-describedby={busy ? `${id}-busy` : undefined}
      disabled={!recorder.canRecord(info.id)}
      onclick={() => openDialog('check', info.id)}
    >
      {m.check_start()}
    </button>
  </div>
  {#if busy}
    <p class="note" id="{id}-busy">{busy}</p>
  {/if}
  {#if now?.over}
    <div class="over" data-check-over>
      <p>
        {m.check_over({ done: String(now.done), total: String(now.total) })}
        {#if skippedNames}{m.check_over_skipped({ controls: skippedNames })}{/if}
        {#if absentNames}{m.check_over_absent({ controls: absentNames })}{/if}
      </p>
      {#if now.named}
        <p>{m.check_map_named()}</p>
      {/if}
      {#if now.upload === 'sending'}
        <p class="note" data-check-upload="sending">{m.check_uploading()}</p>
      {:else if now.upload === 'sent'}
        <p data-check-upload="sent">{m.check_uploaded()}</p>
      {:else if now.upload === 'failed'}
        <p class="note" data-check-upload="failed">{m.check_upload_failed()}</p>
      {/if}
      {#if now.file}
        {@const file = now.file}
        <div class="row">
          {#if toShare}
            <button type="button" onclick={() => shareFile(toShare)}>{m.check_share()}</button>
          {/if}
          <button type="button" onclick={() => saveFile(file)}>{m.check_save()}</button>
        </div>
      {:else}
        <p class="note">{m.check_saved_elsewhere()}</p>
      {/if}
    </div>
  {/if}
</section>

<style>
  @layer components {
    section,
    .over {
      display: grid;
      gap: 8px;
    }

    h3 {
      margin: 0;
      font-size: 11px;
      font-weight: 650;
      font-family: var(--font-mono);
      letter-spacing: 0.12em;
      text-transform: uppercase;
      color: var(--text-muted);
    }

    p {
      margin: 0;
      font-size: 13px;
    }

    .about,
    .note {
      color: var(--text-muted);
    }

    .row {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
  }
</style>
