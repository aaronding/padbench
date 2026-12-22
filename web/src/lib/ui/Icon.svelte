<!--
  The screen's line icons, on a 16-unit grid in the angular style of the rest (square caps, mitre
  joins), drawn in the text colour. They are decoration: whatever carries one also carries its
  words, as text or as its accessible name.
-->
<script lang="ts" module>
  const PATHS = {
    chevron: 'm6 3 5 5-5 5',
    close: 'm3.5 3.5 9 9M12.5 3.5l-9 9',
    gear: 'M6.8 1.5h2.4l.4 2 1.6.9 1.9-.7 1.2 2.1-1.5 1.3v1.8l1.5 1.3-1.2 2.1-1.9-.7-1.6.9-.4 2H6.8l-.4-2-1.6-.9-1.9.7-1.2-2.1 1.5-1.3V7.1L1.7 5.8l1.2-2.1 1.9.7 1.6-.9zM8 6.2 9.8 8 8 9.8 6.2 8z',
    hid: 'M4.5 4.5h7v7h-7zM6.5 1.5v3M9.5 1.5v3M6.5 11.5v3M9.5 11.5v3M1.5 6.5h3M1.5 9.5h3M11.5 6.5h3M11.5 9.5h3',
    keyboard: 'M1.5 4.5h13v7h-13zM4 7h1M7 7h2M11 7h1M5 9.5h6',
    overview: 'M2 2h5v5H2zM9 2h5v5H9zM2 9h5v5H2zM9 9h5v5H9z',
    panel: 'M1.5 2.5h13v11h-13zM10 2.5v11',
    'panel-left': 'M1.5 2.5h13v11h-13zM6 2.5v11',
    swap: 'M2 5.5h11M10.5 3 13 5.5 10.5 8M14 10.5H3M5.5 8 3 10.5 5.5 13',
    details: 'M2 3.5h2M6 3.5h8M2 8h2M6 8h8M2 12.5h2M6 12.5h8',
    timing: 'M1 8h3l2-5 3 10 2-5h4',
    debug: 'M5.5 2.5 2 8l3.5 5.5M10.5 2.5 14 8l-3.5 5.5',
    motion: 'M1.5 9.5 8 6l6.5 3.5M8 1.5v4.5M5 14.5h6M2 12a8 8 0 0 1 12 0',
    device: 'M3 4.5h10l2 7-3 1-2-2.5H6L4 12.5l-3-1z',
    menu: 'M2 4h12M2 8h12M2 12h12',
    help: 'M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 1 0 0-13zM6.2 6.2a1.8 1.8 0 1 1 2.6 1.6c-.5.3-.8.6-.8 1.2v.5M8 11.4v.2',
    globe:
      'M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 1 0 0-13zM1.5 8h13M8 1.5c-3 2.5-3 10.5 0 13M8 1.5c3 2.5 3 10.5 0 13',
    contrast: 'M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 1 0 0-13zM8 1.5v13M8 4h4M8 7h5.5M8 10h5M8 13h3',
    copy: 'M5.5 5.5h8v8h-8zM10.5 5.5v-3h-8v8h3',
    vibrate: 'M5 2.5h6v11H5zM2.5 5v6M13.5 5v6M1 6.5v3M15 6.5v3',
    light: 'M2 10.5h12v3H2zM8 2v5M3.5 3.5l2 3M12.5 3.5l-2 3',
    trigger: 'M5.5 1.5h4l3 5v8h-3v-5l-4-5zM1.5 8.5h3M1.5 11.5h3',
    bulb: 'M8 1.5 12.5 6 10 9.5v2H6v-2L3.5 6zM6.5 14.5h3',
    download: 'M8 1.5v8.5M4.5 6.5 8 10l3.5-3.5M2 11.5v3h12v-3',
    plus: 'M8 2.5v11M2.5 8h11',
    pause: 'M5.5 3v10M10.5 3v10',
    play: 'M4.5 2.5 12.5 8l-8 5.5z',
    layout:
      'M4.5 1.5 7 6H2zM11.5 1.75a2.25 2.25 0 1 0 0 4.5 2.25 2.25 0 1 0 0-4.5zM2.5 9.5h4.5V14H2.5zM9.5 9.5l4.5 4.5M14 9.5l-4.5 4.5',
    auto: 'M8 2a6 6 0 1 0 0 12 6 6 0 1 0 0-12v12',
    sun: 'M8 5a3 3 0 1 0 0 6 3 3 0 1 0 0-6M8 1v2M8 13v2M1 8h2M13 8h2M3 3l1.4 1.4M11.6 11.6 13 13M3 13l1.4-1.4M11.6 4.4 13 3',
    moon: 'M13 10A5.5 5.5 0 0 1 6 3a5.5 5.5 0 1 0 7 7z',
    // An arcade stick, its lever tilted, which upright reads as a figure.
    games: 'M11 1.5a2 2 0 1 0 0 4 2 2 0 1 0 0-4zM10.2 5.3 8 10.5M3.5 10.5h9l2 4h-13z',
    // The tests Games lists: a fighter's high kick, a plane seen from above, a crosshair, a
    // steering wheel, and for the SOCD check two directions pressed against each other.
    kick: 'M12 1.5h2v2h-2zM12.5 5.5 10 9.5l2 2.5-1 2.5M10 9.5 1.5 6M12.5 5.5l2 3M12.5 5.5 9 5',
    plane: 'M8 1.5 9.5 6l5 3.5V11l-5-1-.5 2.5 2 1.5v1L8 14.2 5 15v-1l2-1.5-.5-2.5-5 1V9.5l5-3.5z',
    crosshair: 'M8 2.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 1 0 0-11zM8 1v3M8 12v3M1 8h3M12 8h3M8 8h.01',
    wheel:
      'M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 1 0 0-13zM1.5 8.5h4.5M10 8.5h4.5M8 10v4.5M6 7h4v3H6z',
    opposite: 'M1.5 8h5M4.5 5.5 7 8l-2.5 2.5M14.5 8h-5M11.5 5.5 9 8l2.5 2.5',
    fullscreen: 'M1.5 5.5v-4h4M10.5 1.5h4v4M14.5 10.5v4h-4M5.5 14.5h-4v-4',
    windowed: 'M5.5 1.5v4h-4M14.5 5.5h-4v-4M10.5 14.5v-4h4M1.5 10.5h4v4',
    lock: 'M4 7.5h8v6.5H4zM5.5 7.5V5.5a2.5 2.5 0 0 1 5 0v2',
    gauge: 'M2 12a6 6 0 1 1 12 0M8 11.5l3-4.5M7 12h2',
    bars: 'M1.5 13.5h13M3 13.5v-4h2v4M7 13.5v-9h2v9M11 13.5v-6h2v6',
    recording:
      'M1.5 3.5h13v9h-13zM5 5.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 1 0 0-3zM11 5.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 1 0 0-3zM5 8.5h6M4.5 12.5l1-2h5l1 2'
  } as const;

  export type IconName = keyof typeof PATHS;
</script>

<script lang="ts">
  let { name }: { name: IconName } = $props();
</script>

<svg class="icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
  <path d={PATHS[name]} />
</svg>

<style>
  @layer components {
    .icon {
      display: block;
      flex: none;
      inline-size: 16px;
      block-size: 16px;
      fill: none;
      stroke: currentColor;
      stroke-width: 1.6;
      stroke-linecap: square;
      stroke-linejoin: miter;
    }
  }
</style>
