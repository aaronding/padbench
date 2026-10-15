<!--
  The keyboard's test area in a browser (docs/plan.md, Keyboard source): keys are read in it, only
  there and only while it has focus, so the page's own keyboard navigation keeps working (Escape
  leaves it). In the keyboard's Controller tab, under what it is, and its Raw tab, over its buttons
  live, or while the SOCD check or the check of every control runs, beside its steps instead, and
  while the motion or shoot 'em up test watches the keyboard, in its dialog, so each is played where
  it is read: one area at a time.
-->
<script lang="ts">
  import { getKeyboard } from '$lib/input/keyboard';
  import { m } from '$lib/paraglide/messages.js';

  const keyboard = getKeyboard();
  const hint = $props.id();

  /** Whether the area has focus, so it reads keys. */
  let reading = $state(false);
  let element: HTMLElement | undefined = $state();

  /** Gives the area focus, so it reads keys straight away. */
  export function focus(): void {
    element?.focus();
  }

  /** Whether the area has focus, so reads keys. */
  export function focused(): boolean {
    return reading;
  }

  /** The area reads keys while it is there; the source releases every held key when it goes. */
  function listen(area: HTMLElement): () => void {
    return keyboard.listen(area);
  }
</script>

<!-- The area takes focus to read keys, and says so to screen readers as an application, which
     passes keys to it rather than using them to move through the page. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div
  class="area"
  role="application"
  tabindex="0"
  aria-label={m.keyboard_area_label()}
  aria-describedby={hint}
  data-reading={reading}
  onfocus={() => (reading = true)}
  onblur={() => (reading = false)}
  bind:this={element}
  {@attach listen}
>
  {reading ? m.keyboard_area_reading() : m.keyboard_area_idle()}
</div>
<p id={hint} class="hint">{m.keyboard_area_hint()}</p>

<style>
  @layer components {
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
  }
</style>
