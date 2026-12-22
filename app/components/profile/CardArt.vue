<script setup lang="ts">
// One card's art with its finish layers on top. The art already carries its own frame and name: no text is drawn over it.
// Own CSS, no library: a still layer at rest, full effect when an ancestor sets --live: 1.
// Ancestors set: --live (0|1), --glare-x / --glare-y (%), --foil-shift (%). See useCardTilt.
import type { CardFinish } from '~/utils/cards'

withDefaults(defineProps<{ src: string, alt: string, finish: CardFinish, lazy?: boolean }>(), { lazy: true })
const failed = ref(false)
</script>

<template>
  <span
    class="art"
    :class="`finish-${finish}`"
  >
    <span
      v-if="failed"
      role="img"
      :aria-label="alt"
      class="grid size-full place-items-center text-muted"
    >
      <UIcon
        name="i-lucide-image-off"
        class="size-8"
      />
    </span>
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
  </span>
</template>

<style scoped>
.art {
  display: block;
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

/* Reverse: the foil is on the frame, the middle stays plain. --ring is a mask in the art's own 600x1050 box: the hole follows the
   art's inner window (square TL/BR, big TR/BL curves) about 2px inside it, so the foil overlaps the frame edge and no dark wedge shows. */
.foil,
.finish-gold::after {
  --ring: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 600 1050' preserveAspectRatio='none'%3E%3Cpath fill-rule='evenodd' d='M0 0H600V1050H0ZM38 24H430C497 24 544 71 558 150C564 185 564 220 564 260V1006A3 3 0 0 1 561 1009H170C103 1009 56 962 42 883C36 848 36 813 36 773V27A3 3 0 0 1 39 24Z'/%3E%3C/svg%3E");
}
/* Reverse: fine low-alpha stripes plus a soft sheen that slides with --foil-shift; screen tints the frame (printed text and ornaments stay lighter) */
.finish-reverse .foil {
  --rest: 0.5;
  --gain: 0.3;
  background-size: 240% 240%, 3px 3px;
  mix-blend-mode: screen;
  background-image:
    linear-gradient(115deg, transparent 20%, hsl(200 60% 55% / 0.5) 38%, hsl(265 55% 65% / 0.5) 55%, hsl(320 50% 65% / 0.35) 70%, transparent 88%),
    repeating-linear-gradient(115deg, hsl(215 40% 75% / 0.3) 0 1px, transparent 1px 3px);
  mask: var(--ring) 0 0 / 100% 100% no-repeat;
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

/* Gold foil: the frame ring only (the art window never changes). hard-light lifts the dark frame to gold while printed text and
   ornaments stay lighter, so they remain readable. ::after is a cream sheen, also ring-only, that slides with --foil-shift. */
.finish-gold .foil {
  --rest: 0.72;
  --gain: 0.15;
  background-size: 250% 250%;
  mix-blend-mode: hard-light;
  background-image: linear-gradient(115deg, #b07a00 0%, #dfa400 25%, #f0bb1a 42%, #d69a00 58%, #b98300 78%, #e8b010 100%);
  mask: var(--ring) 0 0 / 100% 100% no-repeat;
}
.finish-gold::after {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  opacity: calc(0.5 + var(--live, 0) * 0.4);
  transition: opacity 0.3s ease-out;
  mix-blend-mode: soft-light;
  background-size: 250% 250%;
  background-position: var(--foil-shift, 50%) var(--foil-shift, 50%);
  background-image: linear-gradient(115deg, transparent 36%, hsl(46 100% 82% / 0.4) 44%, hsl(50 100% 97%) 50%, hsl(46 100% 82% / 0.4) 56%, transparent 64%);
  mask: var(--ring) 0 0 / 100% 100% no-repeat;
}
/* Over the art window gold only gets a faint glare, live only */
.finish-gold .glare {
  opacity: calc(var(--live, 0) * 0.3);
}

@media (prefers-reduced-motion: reduce) {
  .foil,
  .glare {
    transition: none;
  }
  .finish-gold::after {
    transition: none;
  }
  .glare {
    display: none;
  }
}
</style>
