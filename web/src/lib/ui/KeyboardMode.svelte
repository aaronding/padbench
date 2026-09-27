<!--
  Keyboard mode: a keyboard read as a controller. A toggle turns it on and off, and it is off on
  every load. While it is on, the keyboard is a controller like any other, with its card below,
  and this panel holds its key mapping. In a browser it also holds the test area the keyboard is
  read in: only there, and only while it has focus, so the page's own keyboard navigation keeps
  working. Escape leaves the area. In the app the engine captures the mapped keys system-wide,
  so while it does, a notice says so at the top of the panel, with a button that stops it. See
  docs/plan.md, Keyboard source.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import {
    KEYBOARD_CONTROLS,
    type ButtonInfo,
    type KeyMap,
    type KeyboardControl
  } from '$lib/input/contract';
  import { getControllers } from '$lib/input/controllers.svelte';
  import { getEngine } from '$lib/input/engine';
  import { getKeyboard } from '$lib/input/keyboard';
  import { GP2040_KEYS, assign, keyLabel, loadMap, mappable, saveMap } from '$lib/input/keymap';
  import { controlLabel } from '$lib/model/labels';
  import { m } from '$lib/paraglide/messages.js';

  const controllers = getControllers();
  const keyboard = getKeyboard();
  const engine = getEngine();

  /** The map shown and used: GP2040-CE's until the stored one is read, after the page mounts. */
  let map: KeyMap = $state({ ...GP2040_KEYS });
  /** The layout's own labels for keys, where the browser gives them. */
  let layout: ReadonlyMap<string, string> | undefined = $state.raw();
  /** The control waiting for its new key, and whether the last key pressed for it was refused. */
  let changing: KeyboardControl | undefined = $state();
  let refused = $state(false);
  /** Whether the test area has focus, so it reads keys. */
  let reading = $state(false);
  /** Whether the engine refused to capture keys when last asked. */
  let failed = $state(false);

  onMount(() => {
    map = loadMap();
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

  /** In the app, where the engine reads the keyboard, rather than a browser. */
  const inApp = $derived(controllers.sources.engine !== undefined);
  /** Where keyboard mode is available: in a browser, where the keyboard source runs, and in the
   * app while its engine does. */
  const available = $derived(
    controllers.sources.keyboard === 'live' || controllers.sources.engine === 'live'
  );
  /** On while the keyboard's device is there, which in the app is while the engine captures. */
  const on = $derived(controllers.devices.some((c) => c.info.keyboard));

  /** Asks the engine to capture these keys, or none; says so if it cannot. */
  function capture(keys: KeyMap): void {
    const turningOn = Object.keys(keys).length > 0;
    engine.keyboard(keys).then((ok) => (failed = turningOn && !ok));
  }

  function toggle(): void {
    if (inApp) capture(on ? {} : map);
    else if (on) keyboard.off();
    else keyboard.use(map);
  }

  function setMap(next: KeyMap): void {
    map = next;
    saveMap(next);
    if (!on) return;
    if (inApp) capture(next);
    else keyboard.use(next);
  }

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
    setMap(assign(map, control, event.code));
  }

  /** The test area reads keys while it is there; the source releases every held key when it
   * goes. */
  function area(element: HTMLElement): () => void {
    return keyboard.listen(element);
  }

  const label = (control: KeyboardControl) => controlLabel({ id: control } as ButtonInfo);
</script>

<svelte:window onkeydowncapture={takeKey} />

{#if available}
  <div class="keyboard-mode">
    {#if inApp && on}
      <div class="capture" role="status">
        <p>{m.keyboard_capture_on()}</p>
        <button type="button" onclick={() => capture({})}>{m.keyboard_capture_stop()}</button>
      </div>
    {/if}
    <button type="button" aria-pressed={on} onclick={toggle}>{m.keyboard_mode()}</button>
    {#if failed && !on}
      <p role="status">{m.keyboard_capture_failed()}</p>
    {/if}

    {#if on && !inApp}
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

    {#if on}
      <details class="mapping">
        <summary>{m.keyboard_mapping()}</summary>
        <table>
          <tbody>
            {#each KEYBOARD_CONTROLS as control (control)}
              {@const code = map[control]}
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
                      onclick={() => setMap(assign(map, control, undefined))}
                    >
                      {m.keyboard_clear()}
                    </button>
                  {/if}
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
        <button type="button" onclick={() => setMap({ ...GP2040_KEYS })}>
          {m.keyboard_defaults()}
        </button>
      </details>
    {/if}
  </div>
{/if}

<style>
  @layer components {
    .keyboard-mode {
      margin-block: 0.75rem;
    }

    .capture {
      margin-block-end: 0.5rem;
      padding: 0.75rem;
      border: 3px solid currentColor;
      border-radius: 0.4rem;
      font-weight: 600;
    }

    .capture p {
      margin-block: 0 0.5rem;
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
