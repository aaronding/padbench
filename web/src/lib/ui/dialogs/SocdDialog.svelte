<!--
  The SOCD check's dialog (docs/plan.md, Details panel), about one pad with a d-pad, which Games
  opens, and on a leverless layout or the keyboard the Opposite directions card's Check: the check,
  a step at a time, and its results (OppositeDirections.svelte). The check starts as the dialog
  opens and stops as it closes, so no press outside it is read as a step.
-->
<script lang="ts">
  import type { DeviceId } from '$lib/input/contract';
  import { getControllers } from '$lib/input/controllers.svelte';
  import { m } from '$lib/paraglide/messages.js';
  import OppositeDirections from '../OppositeDirections.svelte';
  import Dialog from './Dialog.svelte';

  let {
    open,
    onclose,
    device
  }: { open: boolean; onclose: () => void; device: DeviceId | undefined } = $props();

  const controllers = getControllers();
  const controller = $derived(controllers.devices.find((c) => c.info.id === device));
</script>

<Dialog {open} {onclose} title={m.socd_title()} name="socd">
  {#if controller}
    <OppositeDirections {controller} />
  {/if}
</Dialog>
