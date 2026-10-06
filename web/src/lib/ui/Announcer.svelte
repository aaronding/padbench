<!--
  What screen readers are told as it happens: controllers connecting and disconnecting, and the
  debugging details shown or hidden. Announcing every press would drown the reader, so presses
  are not; the Buttons list says what is held, and the fighting-game test reads back each command
  performed in its own dialog. Each announcement is its own element, so one that reads like the last is still
  announced.
-->
<script lang="ts">
  import { getControllers, type Announcement } from '$lib/input/controllers.svelte';
  import { m } from '$lib/paraglide/messages.js';
  import { title } from './names';

  const controllers = getControllers();

  function announce(announcement: Announcement): string {
    switch (announcement.kind) {
      case 'details_shown':
        return m.details_shown();
      case 'details_hidden':
        return m.details_hidden();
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
