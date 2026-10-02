<!--
  What screen readers are told as it happens: controllers connecting and disconnecting, each by
  the name the screen gave it then, the debugging details shown or hidden, and now and then a
  motion the motion check found. Announcing every press would drown the reader, so presses are
  not; the Buttons list says what is held. Each announcement is its own element, so one that reads
  like the last is still announced.
-->
<script lang="ts">
  import { getControllers, type Announcement } from '$lib/input/controllers.svelte';
  import { m } from '$lib/paraglide/messages.js';
  import { MOTION_NAMES } from './motion-names';
  import { controlLabel, title } from './names';
  import { getScreen } from './screen/screen-state.svelte';

  const controllers = getControllers();
  const screen = getScreen();

  function announce(announcement: Announcement): string {
    switch (announcement.kind) {
      case 'details_shown':
        return m.details_shown();
      case 'details_hidden':
        return m.details_hidden();
      case 'motion': {
        const { find, device } = announcement;
        const controller = controllers.devices.find((c) => c.info.id === device);
        const control = controller
          ? controlLabel(controller.info, find.control, screen.drawn(controller.info))
          : find.control;
        return m.motion_found({
          // Digit by digit, as the notation is read.
          motion: find.motion.split('').join(' '),
          control,
          name: MOTION_NAMES[find.motion](),
          frames: String(find.frames)
        });
      }
      case 'connected':
      case 'disconnected': {
        const { name, xinput, number, numbered, source, keyboard } = announcement;
        const shown = title(name, xinput, number, numbered, keyboard);
        if (source === 'webhid') {
          return announcement.kind === 'connected'
            ? m.controller_connected_webhid({ name: shown })
            : m.controller_disconnected_webhid({ name: shown });
        }
        return announcement.kind === 'connected'
          ? m.controller_connected({ name: shown })
          : m.controller_disconnected({ name: shown });
      }
    }
  }
</script>

<div class="visually-hidden" aria-live="polite">
  {#each controllers.announcements as announcement (announcement.id)}
    <p>{announce(announcement)}</p>
  {/each}
</div>
