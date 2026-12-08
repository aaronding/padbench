<!--
  The notice of a device the browser lists as a gamepad that padbench set aside as no controller
  (docs/plan.md, The stage), as a headset, a microphone or their dongle, the last the browser lists
  (others.svelte.ts): by its name, or without one where it gives none, that it does not appear to
  be a controller and is not shown. It comes with the later parts, so the first paint does not wait
  on it, and ends in its X, "Not now". Notices.svelte says when it shows, only while no controller
  does, and frames it.
-->
<script lang="ts">
  import { m } from '$lib/paraglide/messages.js';
  import Icon from '../Icon.svelte';
  import { others } from '../others.svelte';
  import { getScreen } from './screen-state.svelte';

  const screen = getScreen();
  /** The device's name, empty where it gives none. */
  const name = $derived(others.last());
</script>

<p class="message">{name ? m.notice_other({ name }) : m.notice_other_unnamed()}</p>
<button
  type="button"
  class="icon-button not-now"
  aria-label={m.notice_not_now()}
  title={m.notice_not_now()}
  onclick={() => screen.dismiss('other')}
>
  <Icon name="close" />
</button>
