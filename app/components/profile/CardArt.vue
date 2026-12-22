<script setup lang="ts">
// One card's art with its finish layers on top. The art already carries its own frame and name: no text is drawn over it.
// Own CSS, no library: a still layer at rest, full effect when an ancestor sets --live: 1.
// Ancestors set: --live (0|1), --glare-x / --glare-y (%), --foil-shift (%). See useCardTilt.
import type { CardFinish } from '~/utils/cards'

withDefaults(defineProps<{ src: string, alt: string, finish: CardFinish, lazy?: boolean }>(), { lazy: true })
const failed = ref(false)
</script>

<template>
  <div
    class="art"
    :class="`finish-${finish}`"
  >
    <div
      v-if="failed"
      role="img"
      :aria-label="alt"
      class="grid size-full place-items-center text-muted"
    >
      <UIcon
        name="i-lucide-image-off"
        class="size-8"
      />
    </div>
    <img
      v-else
      :src="src"
      :alt="alt"
      :loading="lazy ? 'lazy' : 'eager'"
      decoding="async"
      draggable="false"
      class="size-full object-cover"
      @error="failed = true"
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

/* Reverse: the foil is on the frame, the middle stays plain. A ring mask: padding box minus content box.
   The elliptical radius (% of width / height) leaves the hole a ~0.5rem rounded corner: radius minus padding. */
.finish-reverse .foil {
  --rest: 0.55;
  --gain: 0.4;
  padding: 7% 9%;
  border-radius: 11.5% / 8.5%;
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

/* Gold foil: a bright amber/bronze metallic sheen that keeps the art's colours (color-dodge lifts, never tints flat),
   a pale highlight band that slides with --foil-shift, a thin amber rim. Not the medal yellow. */
.finish-gold .foil {
  --rest: 0.4;
  --gain: 0.35;
  background-size: 230% 230%;
  mix-blend-mode: color-dodge;
  box-shadow: inset 0 0 0 2px hsl(34 85% 48% / 0.6);
  background-image: linear-gradient(
    125deg,
    hsl(30 55% 30%) 0%,
    hsl(36 75% 42%) 20%,
    hsl(44 100% 78%) 33%,
    hsl(32 70% 38%) 48%,
    hsl(38 80% 46%) 66%,
    hsl(28 55% 30%) 100%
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
