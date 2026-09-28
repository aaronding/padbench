<!--
  Keyboard mode's part of the keyboard's details: in a browser, the test area the keyboard is read
  in, only there and only while it has focus, so the page's own keyboard navigation keeps working
  (Escape leaves it); and the key mapping, everywhere. The toggle ends the controller tabs
  (KeyboardToggle.svelte), and in the app the notice that the engine captures keys is on the
  stage (KeyboardCapture.svelte). See docs/plan.md, Keyboard source.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { KEYBOARD_CONTROLS, type ButtonInfo, type KeyboardControl } from '$lib/input/contract';
  import { getKeyboard } from '$lib/input/keyboard';
  import { GP2040_KEYS, assign, keyLabel, mappable } from '$lib/input/keymap';
  import { controlLabel } from '$lib/model/labels';
  import { m } from '$lib/paraglide/messages.js';
  import { getKeyboardMode } from './keyboard-mode.svelte';

  const keyboard = getKeyboard();
  const mode = getKeyboardMode();

  /** The layout's own labels for keys, where the browser gives them. */
  let layout: ReadonlyMap<string, string> | undefined = $state.raw();
  /** The control waiting for its new key, and whether the last key pressed for it was refused. */
  let changing: KeyboardControl | undefined = $state();
  let refused = $state(false);
  /** Whether the test area has focus, so it reads keys. */
  let reading = $state(false);

  onMount(() => {
    // Chromium's Keyboard Map API, which TypeScript's DOM types lack.
    const keys = (
      navigator as { keyboard?: { getLayoutMap?(): Promise<ReadonlyMap<string, string>> } }
    ).keyboard;
    keys?.getLayoutMap?.().then(
      (labels) => (layout = labels),
      () => {
        // No labels, then: keys are shown by their codes.
      }
    );
  });

  function startChanging(control: KeyboardControl): void {
    refused = false;
    changing = changing === control ? undefined : control;
  }

  /** While a control waits for its key, the next key pressed anywhere is taken for it. */
  function takeKey(event: KeyboardEvent): void {
    const control = changing;
    if (!control) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.repeat) return;
    if (event.code === 'Escape') {
      changing = undefined;
      return;
    }
    if (!mappable(event.code)) {
      refused = true;
      return;
    }
    changing = undefined;
    refused = false;
    mode.setMap(assign(mode.map, control, event.code));
  }

  /** The test area reads keys while it is there; the source releases every held key when it
   * goes. */
  function area(element: HTMLElement): () => void {
    return keyboard.listen(element);
  }

  const label = (control: KeyboardControl) => controlLabel({ id: control } as ButtonInfo);
</script>

<svelte:window onkeydowncapture={takeKey} />

{#if mode.on}
  <div class="keyboard-mode">
    {#if !mode.inApp}
      <!-- The area takes focus to read keys, and says so to screen readers as an application,
           which passes keys to it rather than using them to move through the page. -->
      <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
      <div
        class="area"
        role="application"
        tabindex="0"
        aria-label={m.keyboard_area_label()}
        aria-describedby="keyboard-area-hint"
        data-reading={reading}
        onfocus={() => (reading = true)}
        onblur={() => (reading = false)}
        {@attach area}
      >
        {reading ? m.keyboard_area_reading() : m.keyboard_area_idle()}
      </div>
      <p id="keyboard-area-hint" class="hint">{m.keyboard_area_hint()}</p>
    {/if}

    <details class="mapping">
      <summary>{m.keyboard_mapping()}</summary>
      <table>
        <tbody>
          {#each KEYBOARD_CONTROLS as control (control)}
            {@const code = mode.map[control]}
            <tr data-control={control}>
              <th scope="row">{label(control)}</th>
              <td>
                {#if changing === control}
                  <span class="waiting" aria-live="polite">
                    {refused ? m.keyboard_key_unusable() : m.keyboard_press_key()}
                  </span>
                {:else if code}
                  <kbd>{keyLabel(code, layout)}</kbd>
                {:else}
                  {m.keyboard_key_none()}
                {/if}
              </td>
              <td>
                <button
                  type="button"
                  aria-label={m.keyboard_change_label({ control: label(control) })}
                  aria-pressed={changing === control}
                  onclick={() => startChanging(control)}
                >
                  {m.keyboard_change()}
                </button>
                {#if code}
                  <button
                    type="button"
                    aria-label={m.keyboard_clear_label({ control: label(control) })}
                    onclick={() => mode.setMap(assign(mode.map, control, undefined))}
                  >
                    {m.keyboard_clear()}
                  </button>
                {/if}
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
      <button type="button" onclick={() => mode.setMap({ ...GP2040_KEYS })}>
        {m.keyboard_defaults()}
      </button>
    </details>
  </div>
{/if}

<style>
  @layer components {
    .keyboard-mode {
      margin-block: 0.75rem;
    }

    .area {
      margin-block-start: 0.5rem;
      padding: 1.25rem;
      border: 2px dashed currentColor;
      border-radius: 0.4rem;
      text-align: center;
    }

    .area[data-reading='true'] {
      border-style: solid;
    }

    .hint {
      font-size: 0.9em;
    }

    .mapping table {
      border-collapse: collapse;
      margin-block: 0.5rem;
    }

    .mapping th {
      text-align: start;
      padding-inline-end: 1rem;
    }

    .mapping td {
      padding-block: 0.15rem;
      padding-inline-end: 0.75rem;
    }
  }
</style>
