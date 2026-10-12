<!--
  Every dialog of the screen, the open one chosen by the page's address or its history entry (see
  dialogs.ts), so Back closes it and /about and /privacy open with theirs. About and Privacy are
  the page's own, since /about and /privacy are prerendered with them open; the others come with
  the tester's later parts (later.svelte.ts), once the page has painted, and one opened before
  they are in opens as they arrive, as does the explanation a "?" opens (Explanation.svelte). Each game is a chunk of its own, loaded as its dialog first
  opens, which opens once it is in, and kept from then on, so it closes as it opened. A game
  writes to its pad through the screen's writes, and offers WebHID on it through the screen's
  sources, or where the browser has none, through the dialog that says where it runs, each handed
  to it here rather than imported, so its chunk shares nothing more with the page's own than it
  must, which keeps the page's first paint as it was (docs/plan.md, Performance).
-->
<script lang="ts">
  import type { Component } from 'svelte';
  import { page } from '$app/state';
  import type { DeviceId } from '$lib/input/contract';
  import { getControllers } from '$lib/input/controllers.svelte';
  import { getWebHid } from '$lib/input/webhid';
  import { laterParts, loadLater } from '../later.svelte';
  import { OnDemand, never } from '../on-demand.svelte';
  import { webHidOffer, type WebHidOffer } from '../pad-source';
  import { getPadWrites, type PadWrites } from '../pad-writes.svelte';
  import { getScreen } from '../screen/screen-state.svelte';
  import AboutDialog from './AboutDialog.svelte';
  import { ROUTED, closeDialog, openDialog, openDialogOf, type ShallowDialog } from './dialogs';
  import PrivacyDialog from './PrivacyDialog.svelte';

  const open = $derived(openDialogOf(page));
  const close = () => closeDialog(page);
  const parts = $derived(laterParts());
  const writes = getPadWrites();
  const toWebHid = webHidOffer(
    { webhid: getWebHid(), screen: getScreen(), controllers: getControllers() },
    () => openDialog('webhid')
  );

  type GameProps = {
    open: boolean;
    onclose: () => void;
    device: DeviceId | undefined;
    writes: PadWrites;
    toWebHid: WebHidOffer;
  };

  /** The games, each a chunk of its own with its dialog and its engine, however large, loaded as
   * its dialog first opens. A new game joins here. */
  const GAMES: Partial<Record<ShallowDialog, OnDemand<{ default: Component<GameProps> }>>> = {
    'fighting-test': new OnDemand(() =>
      import.meta.env.SSR ? never() : import('./FightingTestDialog.svelte')
    ),
    'dodge-test': new OnDemand(() =>
      import.meta.env.SSR ? never() : import('./DodgeTestDialog.svelte')
    ),
    'shooter-test': new OnDemand(() =>
      import.meta.env.SSR ? never() : import('./ShooterTestDialog.svelte')
    ),
    'racing-test': new OnDemand(() =>
      import.meta.env.SSR ? never() : import('./RacingTestDialog.svelte')
    )
  };
  const games = Object.entries(GAMES) as [
    ShallowDialog,
    NonNullable<(typeof GAMES)[ShallowDialog]>
  ][];

  // A game loads as its dialog opens. Should the load after the first paint have failed, any
  // other dialog opened tries it again.
  $effect(() => {
    if (open === undefined || (ROUTED as readonly string[]).includes(open)) return;
    const game = GAMES[open as ShallowDialog];
    void (game ? game.load() : loadLater());
  });
</script>

<AboutDialog open={open === 'about'} onclose={close} />
<PrivacyDialog open={open === 'privacy'} onclose={close} />
{#if parts}
  <parts.FeedbackDialog open={open === 'feedback'} onclose={close} />
  <parts.SourcesDialog open={open === 'source'} onclose={close} />
  <parts.AppDialog open={open === 'app'} onclose={close} />
  <parts.WebHidDialog open={open === 'webhid'} onclose={close} />
  <parts.SwitchDialog open={open === 'switch'} onclose={close} device={page.state.device} />
  <parts.CheckDialog open={open === 'check'} onclose={close} device={page.state.device} />
  <parts.GuessDialog open={open === 'guess'} onclose={close} device={page.state.device} />
  <parts.SocdDialog open={open === 'socd'} onclose={close} device={page.state.device} />
  <parts.RecordingDetails />
  <parts.Explanation />
{/if}
{#each games as [name, game] (name)}
  {#if game.value}
    {@const Game = game.value.default}
    <Game open={open === name} onclose={close} device={page.state.device} {writes} {toWebHid} />
  {/if}
{/each}
