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

/* Reverse: the foil is on the frame, the middle stays plain. The outer edge is the .art clip (one radius, nothing leaks);
   the mask punches a rounded hole: an SVG stretched over the box (rx 2.5% of width, ry 1.5% of height = ~0.5rem on a 4:7 card). */
.finish-reverse .foil {
  --rest: 0.55;
  --gain: 0.4;
  background-size: 220% 220%;
  mix-blend-mode: screen;
  background-image: repeating-linear-gradient(
    115deg,
    hsl(210 40% 92% / 0.9) 0 7px,
    hsl(255 55% 72% / 0.7) 7px 14px,
    hsl(190 60% 80% / 0.8) 14px 21px
  );
  mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100' preserveAspectRatio='none'%3E%3Cpath fill-rule='evenodd' d='M0 0H100V100H0ZM11.5 7H88.5A2.5 1.5 0 0 1 91 8.5V91.5A2.5 1.5 0 0 1 88.5 93H11.5A2.5 1.5 0 0 1 9 91.5V8.5A2.5 1.5 0 0 1 11.5 7Z'/%3E%3C/svg%3E") 0 0 / 100% 100% no-repeat;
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

/* Gold foil: bright metallic gold (hue 38-48, saturated, not the pale medal yellow). Overlay keeps the art's colours;
   a cream highlight band slides with --foil-shift, a warm shadow band trails it, fine diagonal lines give the foil grain. */
.finish-gold .foil {
  --rest: 0.6;
  --gain: 0.3;
  background-size: 230% 230%;
  mix-blend-mode: overlay;
  box-shadow: inset 0 0 0 2px hsl(44 100% 78% / 0.7);
  background-image:
    repeating-linear-gradient(125deg, transparent 0 5px, hsl(48 100% 96% / 0.4) 5px 7px),
    linear-gradient(
      125deg,
      hsl(40 95% 55%) 0%,
      hsl(44 100% 68%) 22%,
      hsl(48 100% 94%) 34%,
      hsl(42 95% 62%) 46%,
      hsl(38 90% 46%) 60%,
      hsl(43 100% 66%) 78%,
      hsl(46 100% 82%) 100%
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
