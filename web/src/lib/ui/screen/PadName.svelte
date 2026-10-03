<!--
  The chosen controller's name, heading the stage (docs/plan.md, The stage): its model's once one
  is recognised, or failing one the name it reports; and under it what is known of it: what a
  copied id presents it as, its connection and ids, marked when WebHID reads it or when it plays
  from a recording, and "Which pad is this?" where that is not settled, which the Controller tab asks. The name opens its
  Controller tab at what the pad is, and so does a press anywhere on what is under it.
-->
<script lang="ts">
  import type { Controller } from '$lib/input/controllers.svelte';
  import { getControllers } from '$lib/input/controllers.svelte';
  import { modelName, NONE } from '$lib/model/models';
  import { m } from '$lib/paraglide/messages.js';
  import Icon from '../Icon.svelte';
  import { nameOf } from '../names';
  import { getScreen } from './screen-state.svelte';

  let { controller }: { controller: Controller } = $props();

  const controllers = getControllers();
  const screen = getScreen();

  const hex = (n: number) => n.toString(16).padStart(4, '0');
  const busText = { usb: m.bus_usb, bluetooth: m.bus_bluetooth, dongle: m.bus_dongle } as const;

  const info = $derived(controller.info);
  const known = $derived(screen.recognise(info));
  const name = $derived(known.model ? modelName(known.model) : nameOf(controller, controllers));
  /** Whether the Controller tab asks which pad this is: models fit and none is settled, or the pad
   * reports nothing to find one by. */
  const asks = $derived(
    screen.models !== undefined &&
      !known.model &&
      screen.answer(info) !== NONE &&
      !info.keyboard &&
      (known.candidates.length > 0 || (info.name === undefined && info.vendor === undefined))
  );
  const ids = $derived.by(() => {
    const parts: string[] = [];
    const bus = info.bus === 'unknown' ? known.bus : info.bus;
    if (known.presentsAs) parts.push(m.pad_presents_as({ name: known.presentsAs }));
    if (bus) parts.push(busText[bus]());
    if (info.vendor !== undefined && info.product !== undefined) {
      parts.push(`${hex(info.vendor)}:${hex(info.product)}`);
    }
    return parts.join(' · ');
  });
</script>

<div class="pad-name" data-pad-name>
  <button
    type="button"
    class="name"
    aria-controls="details"
    onclick={() => screen.open('controller', 'identity')}
  >
    <span>{name}</span>
    <Icon name="chevron" />
  </button>
  <!-- The keyboard has no ids and no model to ask about, so nothing goes under its name but
       that it plays from a recording, where it does. -->
  {#if !info.keyboard || info.recording !== undefined}
    <p class="about">
      {#if !info.keyboard}
        {#if asks}
          <strong class="ask" data-ask="which-pad">{m.which_pad()}</strong>
        {/if}
        {ids || (asks ? '' : m.pad_model_unknown())}
      {/if}
      {#if info.source === 'webhid'}
        <span class="mark"><Icon name="hid" />{m.pad_webhid()}</span>
      {/if}
      {#if info.recording !== undefined}
        <span class="mark" data-recording title={info.recording}
          ><Icon name="recording" />{m.pad_recording()}</span
        >
      {/if}
    </p>
  {/if}
</div>

<style>
  @layer components {
    .pad-name {
      position: relative;
      display: grid;
      align-content: start;
      gap: 1px;
      min-inline-size: 0;
    }

    .name {
      --cut-control: 0px;
      display: flex;
      align-items: center;
      gap: 6px;
      min-inline-size: 0;
      min-block-size: 0;
      padding: 0;
      border: 0;
      background: none;
      color: var(--text);
      font-size: 18px;
      font-weight: 700;
      line-height: 1.25;
      text-align: start;
    }

    .name > span {
      min-inline-size: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    /* What is under the name opens the Controller tab too. */
    .name::after {
      content: '';
      position: absolute;
      inset: 0;
    }

    .name:hover {
      background: none;
    }

    .name:hover > span {
      text-decoration: underline;
      text-underline-offset: 3px;
    }

    .name :global(.icon) {
      flex: none;
      inline-size: 13px;
      block-size: 13px;
      color: var(--text-muted);
    }

    .about {
      margin: 0;
      font-size: 12px;
      color: var(--text-muted);
    }

    .ask {
      color: var(--accent-text);
    }

    .mark {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      color: var(--accent-text);
      font-weight: 700;
      vertical-align: bottom;
    }

    .mark :global(.icon) {
      inline-size: 13px;
      block-size: 13px;
    }
  }
</style>
