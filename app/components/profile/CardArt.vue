<script setup lang="ts">
// One card's art with its finish layers on top. The art already carries its own frame and name: no text is drawn over it.
// Own CSS, no library: a tier border always; the tier's foil and a glare only while an ancestor sets --live: 1.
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
    <span class="face">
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
  </span>
</template>

<style scoped>
/* The tiers are data: each .finish-x sets its border (--edge), hover glow (--glow) and foil stack; the shared rules draw.
   The edge is the padding round the face, so the art keeps its 4:7 box. */
.art {
  display: block;
  padding: clamp(3px, 2.4%, 7px);
  border-radius: 0.5rem;
  background: var(--edge);
  box-shadow: 0 0 calc(var(--live, 0) * 1.25rem) var(--glow);
  transition: box-shadow 0.3s;
}
.face {
  display: block;
  position: relative;
  aspect-ratio: 4 / 7;
  overflow: hidden;
  border-radius: 0.3rem;
  background: var(--ui-bg-accented);
  isolation: isolate;
}
.foil,
.glare {
  position: absolute;
  inset: 0;
  pointer-events: none;
  transition: opacity 0.3s ease-out;
}
/* One foil over art and frame alike, only while live */
.foil {
  opacity: calc(var(--live, 0) * var(--strength, 0));
  background-image: var(--foil);
  background-size: var(--size);
  background-position: var(--position);
  background-blend-mode: var(--layers, normal);
  mix-blend-mode: var(--blend);
  filter: var(--damp, none);
}
.glare {
  opacity: calc(var(--live, 0) * var(--glare, 0.6));
  mix-blend-mode: overlay;
  background: radial-gradient(
    farthest-corner circle at var(--glare-x, 50%) var(--glare-y, 30%),
    hsl(0 0% 100% / 0.75),
    hsl(0 0% 100% / 0.15) 38%,
    transparent 62%
  );
}

/* Plain: grey metal, glare only */
.finish-plain {
  --edge: linear-gradient(135deg, #e4e4e7, #71717a 35%, #d4d4d8 60%, #52525b);
  --glow: rgb(161 161 170 / 0.8);
}
.finish-plain .foil {
  display: none;
}

/* Holo: a diagonal spectrum sweep that slides with the pointer */
.finish-holo {
  --edge: linear-gradient(135deg, #a5f3fc, #22b8d6 30%, #cbd5e1 55%, #0e96b8 80%, #67e8f9);
  --glow: rgb(34 211 238 / 0.85);
  --foil: repeating-linear-gradient(115deg, hsl(350 95% 62%) 0%, hsl(45 100% 60%) 6%, hsl(130 85% 55%) 12%, hsl(190 100% 60%) 18%, hsl(235 95% 68%) 24%, hsl(295 90% 65%) 30%, hsl(350 95% 62%) 36%);
  --size: 250% 250%;
  --position: var(--foil-shift, 50%) var(--foil-shift, 50%);
  --blend: color-dodge;
  --damp: brightness(0.6) contrast(1.3);
  --strength: 0.6;
}

/* Reverse: two sizes of glitter that shift against each other, over a cool sheen */
.finish-reverse {
  --edge: linear-gradient(135deg, #ddd6fe, #7c3aed 30%, #a78bfa 55%, #4c1d95 80%, #8b5cf6);
  --glow: rgb(139 92 246 / 0.9);
  --foil:
    url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='f' x='0' y='0' width='100%25' height='100%25' color-interpolation-filters='sRGB'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.42' numOctaves='1' seed='3' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 0.92 0 0 0 0 0.98 0 0 0 0 1 14 0 0 0 -9.3'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23f)'/%3E%3C/svg%3E"),
    url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='130' height='130'%3E%3Cfilter id='f' x='0' y='0' width='100%25' height='100%25' color-interpolation-filters='sRGB'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.5' numOctaves='1' seed='11' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 0.55 0 0 0 0 0.35 0 0 0 0 1 14 0 0 0 -9.3'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23f)'/%3E%3C/svg%3E"),
    radial-gradient(farthest-corner circle at var(--glare-x, 50%) var(--glare-y, 30%), hsl(215 100% 72% / 0.55), hsl(265 90% 62% / 0.3) 45%, hsl(245 80% 45% / 0.15));
  --size: 160px 160px, 130px 130px, 100% 100%;
  --position: var(--glare-x, 50%) var(--glare-y, 30%), var(--foil-shift, 50%) var(--foil-shift, 50%), 0 0;
  --blend: hard-light;
  --strength: 0.7;
}

/* Rainbow (radiant): liquid contours and a fine checker over a spectrum burst centred on the pointer */
.finish-rainbow {
  --edge: conic-gradient(from 30deg, #ff3b4e, #ff9f1a, #ffe81a, #2fd45a, #19c8ff, #5b5bff, #d83bff, #ff3b4e);
  --glow: rgb(236 72 153 / 0.85);
  --foil:
    url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 300 525' preserveAspectRatio='none'%3E%3Cfilter id='f' x='0' y='0' width='100%25' height='100%25' color-interpolation-filters='sRGB'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.011 .008' numOctaves='3' seed='7'/%3E%3CfeColorMatrix type='saturate' values='0'/%3E%3CfeComponentTransfer%3E%3CfeFuncR type='table' tableValues='0 1 .1 .9 0 1 .2 1'/%3E%3CfeFuncG type='table' tableValues='0 1 .1 .9 0 1 .2 1'/%3E%3CfeFuncB type='table' tableValues='0 1 .1 .9 0 1 .2 1'/%3E%3CfeFuncA type='table' tableValues='1 1'/%3E%3C/feComponentTransfer%3E%3C/filter%3E%3Crect width='300' height='525' filter='url(%23f)'/%3E%3C/svg%3E"),
    repeating-conic-gradient(hsl(0 0% 100% / 0.22) 0 25%, transparent 0 50%),
    conic-gradient(from 10deg at var(--glare-x, 50%) var(--glare-y, 30%), hsl(190 100% 60%), hsl(230 95% 55%) 22deg, hsl(0 0% 70%) 40deg, hsl(0 0% 85%) 60deg, hsl(350 95% 55%) 78deg, hsl(25 100% 58%) 95deg, hsl(0 0% 80%) 115deg, hsl(220 90% 60%) 140deg, hsl(190 100% 65%) 165deg, hsl(0 0% 75%) 190deg, hsl(120 90% 50%) 212deg, hsl(180 100% 60%) 232deg, hsl(0 0% 70%) 255deg, hsl(45 100% 70%) 275deg, hsl(0 0% 90%) 295deg, hsl(200 90% 60%) 330deg, hsl(190 100% 60%));
  --size: 100% 100%, 26px 26px, 100% 100%;
  --layers: soft-light, normal, normal;
  --blend: color-dodge;
  --damp: brightness(0.55) contrast(1.5) saturate(1.3);
  --strength: 0.65;
  --glare: 0.42;
}
/* color-dodge bleaches pale art: while live the art steps down a little, so the burst has room to show on it */
.finish-rainbow img {
  filter: brightness(calc(1 - var(--live, 0) * 0.18)) contrast(calc(1 + var(--live, 0) * 0.12));
  transition: filter 0.3s ease-out;
}

/* Gold: gold glitter and a warm sweep, no tint. Overlay keys on the art underneath: black stays black (hard-light screened the
   light foil into it and turned the 2026 black panels olive), mid tones pick up the gold, and on white art the foil barely
   shows, the gold border carries it there. Strength stays 0.8: the gold is meant to be subtle. */
.finish-gold {
  --edge: radial-gradient(circle at 30% 20%, #fff3c4, #f0bb1a 35%, #a87008 70%, #e8b010);
  --glow: rgb(240 187 26 / 0.9);
  --foil:
    url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='f' x='0' y='0' width='100%25' height='100%25' color-interpolation-filters='sRGB'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.42' numOctaves='1' seed='5' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 1 0 0 0 0 0.93 0 0 0 0 0.62 14 0 0 0 -9.3'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23f)'/%3E%3C/svg%3E"),
    url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='130' height='130'%3E%3Cfilter id='f' x='0' y='0' width='100%25' height='100%25' color-interpolation-filters='sRGB'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.5' numOctaves='1' seed='9' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 0.85 0 0 0 0 0.55 0 0 0 0 0 14 0 0 0 -8.8'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23f)'/%3E%3C/svg%3E"),
    linear-gradient(115deg, transparent 38%, hsl(45 100% 72% / 0.45) 45%, hsl(48 100% 85% / 0.7) 50%, hsl(45 100% 72% / 0.45) 55%, transparent 62%);
  --size: 160px 160px, 130px 130px, 250% 250%;
  --position: var(--glare-x, 50%) var(--glare-y, 30%), var(--foil-shift, 50%) var(--foil-shift, 50%), var(--foil-shift, 50%) var(--foil-shift, 50%);
  --blend: overlay;
  --strength: 0.8;
  --glare: 0.42;
}

/* Reduced motion: the border and a still, faint foil. No glare, no transitions (the overlay sets --live: 1, so it is ignored here). */
@media (prefers-reduced-motion: reduce) {
  .art,
  .foil {
    transition: none;
  }
  .foil {
    opacity: calc(var(--strength, 0) * 0.35);
  }
  .glare {
    display: none;
  }
  .finish-rainbow img {
    filter: none;
    transition: none;
  }
}
</style>
