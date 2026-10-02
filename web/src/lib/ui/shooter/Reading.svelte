<!--
  One of the shooter test's readings: its name, its value, and in a line under them what it is.
-->
<script lang="ts">
  let {
    label,
    value,
    about,
    name
  }: { label: string; value: string; about?: string; name: string } = $props();
</script>

<div class="reading" data-reading={name}>
  <dt>{label}</dt>
  <dd class="value num">{value}</dd>
  {#if about}
    <dd class="about">{about}</dd>
  {/if}
</div>

<style>
  @layer components {
    .reading {
      display: grid;
      gap: 1px;
    }

    dt {
      font-size: 11px;
      font-weight: 650;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--text-muted);
    }

    dd {
      margin: 0;
    }

    .value {
      font-size: 15px;
      font-weight: 650;
    }

    .about {
      font-size: 12px;
      color: var(--text-muted);
    }
  }
</style>
