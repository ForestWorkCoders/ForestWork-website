<script setup lang="ts">
// One card's art with its finish layers on top. The art already carries its own frame and name: no text is drawn over it.
// Own CSS, no library: a still layer at rest, full effect when an ancestor sets --live: 1.
// Ancestors set: --live (0|1), --glare-x / --glare-y (%), --foil-shift (%). See useCardTilt.
import type { CardFinish } from '~/utils/cards'

withDefaults(defineProps<{ src: string, alt: string, finish: CardFinish, lazy?: boolean }>(), { lazy: true })
</script>

<template>
  <div
    class="art"
    :class="`finish-${finish}`"
  >
    <img
      :src="src"
      :alt="alt"
      :loading="lazy ? 'lazy' : 'eager'"
      decoding="async"
      draggable="false"
      class="size-full object-cover"
    >
    <span
      class="foil"
      aria-hidden="true"
    />
    <span
      class="glare"
      aria-hidden="true"
    />
  </div>
</template>

<style scoped>
.art {
  position: relative;
  aspect-ratio: 4 / 7;
  overflow: hidden;
  border-radius: 0.5rem;
  background: var(--ui-bg-accented);
}
.foil,
.glare {
  position: absolute;
  inset: 0;
  pointer-events: none;
  transition: opacity 0.3s ease-out;
}
/* Rest strength (--rest) plus what the live effect adds (--gain) */
.foil {
  opacity: calc(var(--rest, 0) + var(--live, 0) * var(--gain, 0));
  background-position: var(--foil-shift, 50%) var(--foil-shift, 50%);
}
.glare {
  opacity: calc(var(--live, 0) * 0.85);
  mix-blend-mode: overlay;
  background: radial-gradient(
    farthest-corner circle at var(--glare-x, 50%) var(--glare-y, 30%),
    hsl(0 0% 100% / 0.75),
    hsl(0 0% 100% / 0.15) 38%,
    transparent 62%
  );
}

.finish-plain .foil {
  display: none;
}

/* Holo: a cool diagonal sheen that slides across the art */
.finish-holo .foil {
  --rest: 0.3;
  --gain: 0.45;
  background-size: 260% 260%;
  mix-blend-mode: color-dodge;
  background-image: linear-gradient(
    115deg,
    transparent 15%,
    hsl(185 95% 72% / 0.8) 32%,
    hsl(290 90% 78% / 0.8) 48%,
    hsl(55 95% 72% / 0.8) 64%,
    transparent 82%
  );
}

/* Reverse: the foil is on the frame, the middle stays plain. A ring mask: padding box minus content box. */
.finish-reverse .foil {
  --rest: 0.55;
  --gain: 0.4;
  padding: 7% 9%;
  background-size: 220% 220%;
  mix-blend-mode: screen;
  background-image: repeating-linear-gradient(
    115deg,
    hsl(210 40% 92% / 0.9) 0 7px,
    hsl(255 55% 72% / 0.7) 7px 14px,
    hsl(190 60% 80% / 0.8) 14px 21px
  );
  -webkit-mask: linear-gradient(black 0 0) content-box, linear-gradient(black 0 0);
  -webkit-mask-composite: xor;
  mask: linear-gradient(black 0 0) content-box exclude, linear-gradient(black 0 0);
}

/* Rainbow: full-spectrum bands across the whole card */
.finish-rainbow .foil {
  --rest: 0.4;
  --gain: 0.4;
  background-size: 300% 300%;
  mix-blend-mode: overlay;
  background-image: linear-gradient(
    105deg,
    hsl(0 90% 60%),
    hsl(40 95% 60%),
    hsl(90 80% 55%),
    hsl(180 85% 55%),
    hsl(240 85% 65%),
    hsl(300 85% 65%),
    hsl(0 90% 60%)
  );
}

/* Gold foil: bronze-leaning metal with a pale highlight band and a thin amber rim. Not the medal yellow. */
.finish-gold .foil {
  --rest: 0.5;
  --gain: 0.35;
  background-size: 230% 230%;
  mix-blend-mode: overlay;
  box-shadow: inset 0 0 0 2px hsl(34 85% 48% / 0.6);
  background-image: linear-gradient(
    125deg,
    hsl(26 85% 26%) 0%,
    hsl(36 92% 48%) 20%,
    hsl(44 100% 82%) 33%,
    hsl(30 85% 34%) 48%,
    hsl(38 90% 54%) 66%,
    hsl(24 80% 28%) 100%
  );
}

@media (prefers-reduced-motion: reduce) {
  .foil,
  .glare {
    transition: none;
  }
  .glare {
    display: none;
  }
}
</style>
