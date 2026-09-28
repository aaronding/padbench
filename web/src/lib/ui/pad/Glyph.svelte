<script lang="ts" module>
  // Symbols drawn as shapes rather than text, so they look the same in every system font.
  export type GlyphName =
    | 'cross'
    | 'circle'
    | 'square'
    | 'triangle'
    | 'arrow'
    | 'view'
    | 'menu'
    | 'ps'
    | 'home'
    | 'minus'
    | 'plus'
    | 'capture'
    | 'share'
    | 'create'
    | 'mute';

  const SYMBOLS: Record<string, GlyphName> = {
    '✕': 'cross',
    '○': 'circle',
    '□': 'square',
    '△': 'triangle'
  };

  // The glyph that stands for a printed label, if one does.
  export function glyphFor(label: string | undefined): GlyphName | undefined {
    return label === undefined ? undefined : SYMBOLS[label];
  }
</script>

<script lang="ts">
  // Drawn on a 20-unit grid centred on 0, then scaled to `size`. Arrows point up.
  let { name, size = 20 }: { name: GlyphName; size?: number } = $props();
</script>

<g class="glyph" transform="scale({size / 20})">
  {#if name === 'cross'}
    <path d="M -6.5 -6.5 L 6.5 6.5 M 6.5 -6.5 L -6.5 6.5" />
  {:else if name === 'circle'}
    <circle r="7" />
  {:else if name === 'square'}
    <rect x="-6.5" y="-6.5" width="13" height="13" rx="0.5" />
  {:else if name === 'triangle'}
    <path d="M 0 -7.5 L 7.5 5.5 L -7.5 5.5 Z" />
  {:else if name === 'arrow'}
    <path class="solid" d="M 0 -6 L 6 3 L -6 3 Z" />
  {:else if name === 'view'}
    <rect x="-7" y="-5" width="9" height="7" rx="1.5" />
    <path d="M -2 5 H 5.5 Q 7 5 7 3.5 V -1" />
  {:else if name === 'menu'}
    <path d="M -7 -5 H 7 M -7 0 H 7 M -7 5 H 7" />
  {:else if name === 'ps'}
    <!-- The letters PS in padbench's angular letters, never the console's logo. -->
    <path d="M -7.5 6 V -6 H -2.5 L -1 -4.5 V -1.5 L -2.5 0 H -7.5" />
    <path d="M 7.5 -6 H 2.5 L 1 -4.5 V -1.5 L 2.5 0 H 6 L 7.5 1.5 V 4.5 L 6 6 H 1" />
  {:else if name === 'home'}
    <path d="M -7 -0.5 L 0 -7 L 7 -0.5 M -4.5 -2.5 V 7 H 4.5 V -2.5" />
  {:else if name === 'minus'}
    <path d="M -6 0 H 6" />
  {:else if name === 'plus'}
    <path d="M -6 0 H 6 M 0 -6 V 6" />
  {:else if name === 'capture'}
    <rect x="-6.5" y="-6.5" width="13" height="13" rx="2" />
    <circle class="solid" r="3" />
  {:else if name === 'share'}
    <path d="M 0 5 V -6 M -4.5 -1.5 L 0 -6 L 4.5 -1.5" />
  {:else if name === 'create'}
    <!-- Three rays fanning up from a point below them, apart where they start. -->
    <path d="M 0 1 V -6 M -3.5 2.5 L -7.8 -1.8 M 3.5 2.5 L 7.8 -1.8" />
  {:else if name === 'mute'}
    <!-- A microphone, struck through. -->
    <rect x="-2.5" y="-7.5" width="5" height="9" rx="2.5" />
    <path d="M -5.5 -1.5 A 5.5 5.5 0 0 0 5.5 -1.5 M 0 4 V 7.5 M -3 7.5 H 3 M -7 -7 L 7 7" />
  {/if}
</g>
