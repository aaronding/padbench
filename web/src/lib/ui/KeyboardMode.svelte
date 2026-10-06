<!--
  Keyboard mode's part of the keyboard's details: in a browser, the test area the keyboard is read
  in (KeyboardArea.svelte), except while the SOCD check runs, which has it beside its steps, or the
  motion or shoot 'em up test watches the keyboard, which has it in its dialog; and
  the key mapping, everywhere. The toggle ends the controller tabs
  (KeyboardToggle.svelte), and in the app the notice that the engine captures keys is on the
  stage (screen/Notices.svelte). See docs/plan.md, Keyboard source.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { KEYBOARD_CONTROLS, type ButtonInfo, type KeyboardControl } from '$lib/input/contract';
  import { GP2040_KEYS, assign, keyLabel, mappable } from '$lib/input/keymap';
  import { controlLabel } from '$lib/model/labels';
  import { m } from '$lib/paraglide/messages.js';
  import KeyboardArea from './KeyboardArea.svelte';
  import { getKeyboardMode } from './keyboard-mode.svelte';

  /** Whether the test area is here: the SOCD check has it while it runs, and the fighting-game and
   * shoot 'em up tests while they watch the keyboard. */
  let { area = true }: { area?: boolean } = $props();

  const mode = getKeyboardMode();

  /** The layout's own labels for keys, where the browser gives them. */
  let layout: ReadonlyMap<string, string> | undefined = $state.raw();
  /** The control waiting for its new key, and whether the last key pressed for it was refused. */
  let changing: KeyboardControl | undefined = $state();
  let refused = $state(false);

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

  const label = (control: KeyboardControl) => controlLabel({ id: control } as ButtonInfo);
</script>

<svelte:window onkeydowncapture={takeKey} />

{#if mode.on}
  <div class="keyboard-mode">
    {#if area && !mode.inApp}
      <KeyboardArea />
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
