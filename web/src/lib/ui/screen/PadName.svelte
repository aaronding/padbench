<!--
  The chosen controller's name, heading the stage (docs/plan.md, The stage): its model's once one
  is recognised, or failing one the name it reports; and under it only what warns of something:
  what a copied id presents it as, and that it plays from a recording. Its connection shows on the
  drawing, and its ids and "Which pad is this?" in the Controller tab, which the name opens at what
  the pad is, as a press anywhere on what is under it does. The name takes focus when the control a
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

  const info = $derived(controller.info);
  const known = $derived(screen.recognise(info));
  const name = $derived(known.model ? modelName(known.model) : nameOf(controller, controllers));
</script>

<div class="pad-name" data-pad-name>
  <button
    id={headingId(info.id)}
    type="button"
    class="name"
    aria-controls="details"
    onclick={() => screen.open('controller', 'identity')}
  >
    <span>{name}</span>
    <Icon name="chevron" />
  </button>
  {#if known.presentsAs || info.recording !== undefined}
    <p class="about">
      {#if known.presentsAs}
        {m.pad_presents_as({ name: known.presentsAs })}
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

    /* A line of text rather than an object, so uncut, unclipped, and not what its ::after is
       placed by. */
    .name {
      --cut-control: 0px;
      position: static;
      clip-path: none;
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
      font-size: 12px;
      color: var(--text-muted);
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
