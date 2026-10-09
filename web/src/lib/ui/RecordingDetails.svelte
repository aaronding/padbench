<!--
  Has every recording saved with its pad's details, as Copy details gives them, so whoever it is
  sent to reads them beside it, and with the map that names its numbered controls in this browser,
  from a guided capture or a check of every control, or from its record where the browser numbers
  it as padbench does, so it plays back named (docs/plan.md, Sending a pad's details): Record, the
  stage's notice and the check of every control alike. It draws nothing, and comes with the
  tester's later parts, since the details are written by code the first paint does without.
-->
<script lang="ts">
  import { getControllers } from '$lib/input/controllers.svelte';
  import { getRecorder } from '$lib/input/recorder.svelte';
  import { detailsText } from './details/copy-details';
  import { getPadNames } from './pad-names.svelte';
  import { getPadWrites } from './pad-writes.svelte';
  import { getScreen } from './screen/screen-state.svelte';

  const controllers = getControllers();
  const screen = getScreen();
  const writes = getPadWrites();
  const recorder = getRecorder();
  const names = getPadNames();

  $effect(() => {
    recorder.describe = (device) => {
      const controller = controllers.devices.find((c) => c.info.id === device);
      if (!controller) return undefined;
      return {
        details: detailsText(controller, controllers, screen, writes),
        map: names.carried(screen, controller.info)
      };
    };
    return () => (recorder.describe = undefined);
  });
</script>
