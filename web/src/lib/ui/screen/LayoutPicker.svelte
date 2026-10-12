<!--
  How the chosen pad is drawn (docs/plan.md, Pad tools): in the pad tools, a button, Layout, whose
  tooltip names the layout and the label set it is drawn with, and which opens the layouts, a
  leverless board's two as one, which its drawing then chooses between; the drawing has the label
  sets too (LabelSets.svelte). Both are remembered for the device. On a phone the button keeps only
  its icon, its name in its tooltip and for screen readers. As `change`, in the pad's What it is
  (Identity.svelte), the choice is named, "Pad · Xbox", and the same layouts open from Change after
  it.
-->
<script lang="ts">
  import type { DeviceInfo } from '$lib/input/contract';
  import type { LabelSet } from '$lib/model/controls';
  import { m } from '$lib/paraglide/messages.js';
  import Icon from '../Icon.svelte';
  import { LAYOUTS, type Layout } from '../pad/layouts';
  import Menu from './Menu.svelte';
  import { getScreen, type Drawn } from './screen-state.svelte';

  let {
    info,
    drawn,
    change = false
  }: {
    info: DeviceInfo;
    drawn: Drawn;
    /** Named, with Change after it, rather than the pad tools' Layout. */
    change?: boolean;
  } = $props();

  const screen = getScreen();

  const layoutName: Record<Layout, () => string> = {
    pad: m.layout_pad,
    'fight-pad': m.layout_fight_pad,
    arcade: m.layout_arcade,
    leverless: m.layout_leverless,
    'leverless-keys': m.layout_leverless_keys
  };

  const labelSetName: Record<LabelSet, () => string> = {
    xbox: m.labels_xbox,
    playstation: m.labels_playstation,
    nintendo: m.labels_nintendo
  };

  /** The layouts the choices list: a leverless board's two drawings as one, Leverless, since
   * nothing a board reports tells them apart, and its drawing has the toggle between its
   * directions as round buttons and as keyboard keys (LeverlessDirections.svelte). */
  const CHOICES = LAYOUTS.filter((layout) => layout !== 'leverless-keys');
  /** The choice the layout drawn is listed as. */
  const listed = $derived(drawn.layout === 'leverless-keys' ? 'leverless' : drawn.layout);

  /** The choice, as the tooltip names it: the layout, and its label set. */
  const current = $derived(
    m.layout_with_labels({
      layout: layoutName[drawn.layout](),
      labels: labelSetName[drawn.labels]()
    })
  );

  function choose(layout: Layout, done: () => void): void {
    screen.setDrawn(info, { layout });
    done();
  }
</script>

{#snippet choices(done: () => void)}
  {#each CHOICES as layout (layout)}
    <li>
      <!-- Leverless chosen again keeps the directions as they are drawn. -->
      <button
        type="button"
        aria-pressed={listed === layout}
        onclick={() => choose(listed === layout ? drawn.layout : layout, done)}
      >
        {layoutName[layout]()}
      </button>
    </li>
  {/each}
{/snippet}

{#if change}
  <span data-layout-name>{current}</span>
  <span class="change">
    <Menu label={m.device_layout_change_label()} narrow data-layout-change="">
      {#snippet button()}{m.device_layout_change()}{/snippet}
      {#snippet items(done)}{@render choices(done)}{/snippet}
    </Menu>
  </span>
{:else}
  <Menu class="tool" label={m.toolbar_layout()} title={current} end narrow data-layout-picker="">
    {#snippet button()}
      <Icon name="layout" /><span class="label">{m.toolbar_layout()}</span>
    {/snippet}
    {#snippet items(done)}{@render choices(done)}{/snippet}
  </Menu>
{/if}

<style>
  @layer components {
    /* Change, after the choice's name on its line, as What it is puts Forget and Use WebHID after
       the source's: a line high, as tall as a finger needs, over the row's padding. Its choices
       keep the menu's own weight, not the row's. */
    .change {
      display: inline-flex;
      vertical-align: top;
      margin-inline-start: 0.6em;
      font-weight: normal;
    }

    .change :global(.menu-wrap > button) {
      --cut-control: 0px;
      min-block-size: 24px;
      margin-block: -3px;
      padding: 0;
      border: 0;
      background: none;
      color: var(--accent-text);
      font-size: inherit;
      font-weight: 700;
      text-decoration: underline;
      text-underline-offset: 2px;
    }

    .change :global(.menu-wrap > button:hover) {
      background: none;
      text-decoration-thickness: 2px;
    }
  }
</style>
