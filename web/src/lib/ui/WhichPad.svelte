<!--
  "Which pad is this?" (docs/plan.md, Model matching), in what a pad is, at the top of its
  Controller tab. When models fit its ids or its name and nothing settles which, up to five of them,
  narrowed by the controls beyond a standard pad's it has been seen to press, and "None of these";
  where more fit, or the pad reports no name and no ids, as an XInput pad does in Chrome on Windows,
  a search box over every model. The answer is remembered for the pad's device key and name, or for
  a pad that reports neither ids nor a name, while it is connected; such a pad linked to a reading
  with ids, as an XInput pad to the device Windows makes for it, is asked and answered as that
  reading (see Screen.knownBy). "Not this pad?" asks again, of
  any pad a model was found for, however it was found, with what fits it unanswered.
-->
<script lang="ts">
  import type { Controller } from '$lib/input/controllers.svelte';
  import { tick } from 'svelte';
  import { NONE, modelName, narrow, type Model } from '$lib/model/models';
  import { m } from '$lib/paraglide/messages.js';
  import { getScreen } from './screen/screen-state.svelte';

  let { controller }: { controller: Controller } = $props();

  const screen = getScreen();
  const id = $props.id();

  /** The most models offered as buttons, before it takes the search box. */
  const OFFERED = 5;
  /** The most models the search box lists at once. */
  const LISTED = 8;

  const info = $derived(controller.info);
  /** What the pad is known by: its own reading, or the one with ids it is linked to (see
   * Screen.knownBy). */
  const who = $derived(screen.knownBy(info));
  const known = $derived(screen.recognise(info));
  const answer = $derived(screen.answer(info));
  /** Whether the player asked to choose again, through "Not this pad?". */
  let again = $state(false);
  let query = $state('');
  let search: HTMLInputElement | undefined = $state();
  let ask: HTMLButtonElement | undefined = $state();

  /** A pad that reports no name and no ids, which only a search can place. */
  const nameless = $derived(
    who.name === undefined && who.vendor === undefined && info.keyboard !== true
  );

  /** The models that fit, as though unanswered while asking again, less those lacking a control
   * the pad has been seen to press. */
  const offered = $derived.by(() => {
    void controller.version;
    const fits =
      again && screen.models ? screen.models.recognise(who).candidates : known.candidates;
    return narrow(fits, controller.stats.presses.keys());
  });

  const searching = $derived(
    again || (answer === undefined && (nameless || offered.length > OFFERED))
  );
  const asking = $derived(searching || (answer === undefined && offered.length > 0));

  /** What the search box lists: the models whose names hold what was typed, or before anything
   * is typed, those that fit, or failing any, every model. */
  const found = $derived.by((): readonly Model[] => {
    const models = screen.models;
    if (!models || !searching) return [];
    if (query.trim()) return models.search(query).slice(0, LISTED);
    return (offered.length > 0 ? offered : models.models).slice(0, LISTED);
  });

  /** Keeps focus where a keyboard user was, as the question opens or closes under it. */
  async function focus(to: () => HTMLElement | undefined): Promise<void> {
    await tick();
    to()?.focus();
  }

  function choose(model: string): void {
    screen.setAnswer(info, model);
    again = false;
    query = '';
    void focus(() => ask);
  }

  function reopen(): void {
    again = true;
    void focus(() => search);
  }

  function cancel(): void {
    again = false;
    query = '';
    void focus(() => ask);
  }
</script>

{#if screen.models && asking}
  <section class="which" aria-labelledby="{id}-title" data-question="which-pad">
    <h3 id="{id}-title">{m.which_pad()}</h3>
    <p class="why">
      {nameless ? m.which_pad_nameless() : again ? m.which_pad_choose() : m.which_pad_several()}
    </p>
    {#if searching}
      <label class="field">
        {m.which_pad_search()}
        <input
          type="search"
          autocomplete="off"
          spellcheck="false"
          bind:this={search}
          bind:value={query}
        />
      </label>
    {/if}
    <ul class="models">
      {#each searching ? found : offered as model (model.id)}
        <li>
          <button type="button" data-model={model.id} onclick={() => choose(model.id)}>
            {modelName(model)}
          </button>
        </li>
      {:else}
        <li class="none">{m.which_pad_no_match()}</li>
      {/each}
    </ul>
    <p class="actions">
      <button type="button" data-model={NONE} onclick={() => choose(NONE)}>
        {m.which_pad_none()}
      </button>
      {#if again}
        <button type="button" onclick={cancel}>{m.which_pad_cancel()}</button>
      {/if}
    </p>
  </section>
{:else if screen.models && (known.model || answer === NONE)}
  <p class="actions">
    <button type="button" data-ask="which-pad" bind:this={ask} onclick={reopen}>
      {known.model ? m.which_pad_again() : m.which_pad()}
    </button>
  </p>
{/if}

<style>
  @layer components {
    .which {
      display: grid;
      gap: 8px;
      margin-block: 0.75rem;
    }

    h3 {
      margin: 0;
      font-size: 11px;
      font-weight: 650;
      font-family: var(--font-mono);
      letter-spacing: 0.12em;
      text-transform: uppercase;
      color: var(--text-muted);
    }

    .why {
      margin: 0;
      font-size: 13px;
    }

    .field {
      display: grid;
      gap: 4px;
      font-size: 13px;
    }

    .field input {
      padding-block: 7px;
      padding-inline: 9px;
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--text);
      font: inherit;
    }

    .models {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin: 0;
      padding: 0;
      list-style: none;
    }

    .none {
      font-size: 13px;
      color: var(--text-muted);
    }

    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-block: 0.25rem 0.5rem;
    }
  }
</style>
