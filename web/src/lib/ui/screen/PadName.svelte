<!--
  The chosen controller's name, heading the stage (docs/plan.md, The stage): its model's once one
  is recognised, or failing one the name it reports, with its USB/Bluetooth IDs and any recording
  mark inline on the first row so native pads stay on a single line; and a second row only when a
  copied id presents it as another controller, paired beside Layout in the card header. Clicking
  the name opens the Raw panel (or the phone menu at Raw). The name takes focus when the control a
  keyboard user was on goes away.
-->
<script lang="ts">
  import type { Controller } from '$lib/input/controllers.svelte';
  import { getControllers } from '$lib/input/controllers.svelte';
  import { modelName } from '$lib/model/models';
  import { m } from '$lib/paraglide/messages.js';
  import { headingId } from '../headings';
  import Icon from '../Icon.svelte';
  import { nameOf } from '../names';
  import { getScreen } from './screen-state.svelte';

  let { controller }: { controller: Controller } = $props();

  const controllers = getControllers();
  const screen = getScreen();

  const hex = (n: number) => n.toString(16).padStart(4, '0');

  const info = $derived(controller.info);
  const known = $derived(screen.recognise(info));
  const name = $derived(known.model ? modelName(known.model) : nameOf(controller, controllers));
  const ids = $derived(
    info.vendor !== undefined && info.product !== undefined
      ? `${hex(info.vendor)}:${hex(info.product)}`
      : undefined
  );
</script>

<div class="pad-name" data-pad-name>
  <div class="title-row">
    <button
      id={headingId(info.id)}
      type="button"
      class="name"
      aria-controls="details"
      onclick={() => screen.open('raw')}
    >
      <span>{name}</span>
      <Icon name="chevron" />
    </button>
    {#if ids}
      <span class="ids num" data-ids>{ids}</span>
    {/if}
    {#if info.recording !== undefined}
      <span class="mark" data-recording title={info.recording}
        ><Icon name="recording" />{m.pad_recording()}</span
      >
    {/if}
  </div>
  {#if known.presentsAs}
    <p class="about">
      <span class="meta" data-presents-as>{m.pad_presents_as({ name: known.presentsAs })}</span>
    </p>
  {/if}
</div>

<style>
  @layer components {
    .pad-name {
      position: relative;
      display: grid;
      align-content: center;
      gap: 2px;
      min-inline-size: 0;
    }

    .title-row {
      display: flex;
      align-items: baseline;
      gap: 8px;
      min-inline-size: 0;
    }

    /* A line of text rather than an object, so uncut, unclipped, and not what its ::after is
       placed by. */
    .name {
      --cut-control: 0px;
      position: static;
      clip-path: none;
      display: flex;
      flex: 0 1 auto;
      align-items: center;
      gap: 5px;
      max-inline-size: 100%;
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

    /* What is under the name opens the Raw panel too. */
    .name::after {
      content: '';
      position: absolute;
      inset: 0;
      inline-size: auto;
      block-size: auto;
      border: 0;
      clip-path: none;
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
      min-inline-size: 0;
      font-size: 12px;
      line-height: 1.3;
      color: var(--text-muted);
    }

    .ids {
      flex: none;
      font-family: var(--font-mono);
      font-size: 11.5px;
      color: var(--text-muted);
      white-space: nowrap;
    }

    .meta {
      display: block;
      min-inline-size: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .mark {
      flex: none;
      display: inline-flex;
      align-items: center;
      gap: 3px;
      color: var(--accent-text);
      font-size: 12px;
      font-weight: 700;
      white-space: nowrap;
    }

    .mark :global(.icon) {
      inline-size: 13px;
      block-size: 13px;
    }
  }
</style>
