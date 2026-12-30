<script setup lang="ts">
// The VODs tab of every tournament page. Pass the tournament's videos; with none
// it shows an empty state.
import type { TournamentVideo } from '~/types/vods'

const props = withDefaults(defineProps<{ videos?: TournamentVideo[] }>(), { videos: () => [] })

const GROUPS = [
  { kind: 'intro', label: '介紹影片 · Intro', icon: 'i-lucide-clapperboard', inPage: true },
  { kind: 'stream', label: '實況轉播 · Stream', icon: 'i-lucide-radio', inPage: false },
  { kind: 'archive', label: '賽事存檔 · Stream Archives', icon: 'i-lucide-archive', inPage: false },
  { kind: 'montage', label: '精華 · Montage', icon: 'i-lucide-zap', inPage: true }
]
const YOUTUBE_ID = /(?:youtube\.com\/(?:watch\?(?:[^#]*&)?v=|live\/)|youtu\.be\/)([\w-]{11})/

const kindOf = (v: TournamentVideo) => (GROUPS.some(g => g.kind === v.kind) ? v.kind : 'archive')

function toEntry(v: TournamentVideo, inPage: boolean) {
  const id = v.url.match(YOUTUBE_ID)?.[1]
  return {
    url: v.url,
    title: v.title || '比賽影片',
    thumbnail: id ? `https://i.ytimg.com/vi/${id}/mqdefault.jpg` : '',
    playerId: inPage && v.embed ? id : undefined
  }
}

function toGroup(group: typeof GROUPS[number]) {
  const entries = props.videos.filter(v => kindOf(v) === group.kind).map(v => toEntry(v, group.inPage))
  return { ...group, players: entries.filter(e => e.playerId), cards: entries.filter(e => !e.playerId) }
}

const groups = computed(() => GROUPS.map(toGroup).filter(g => g.players.length || g.cards.length))
</script>

<template>
  <div class="px-4 md:px-6 mt-8 space-y-12 animate-fade-in pb-12">
    <div
      v-if="!videos.length"
      class="text-muted text-center py-8"
    >
      尚未有影音記錄。
    </div>

    <section
      v-for="group in groups"
      :key="group.kind"
    >
      <TournamentSectionTitle :icon="group.icon">
        {{ group.label }}
      </TournamentSectionTitle>

      <div
        v-if="group.players.length"
        class="space-y-4 mb-4"
      >
        <TournamentYouTubePlayer
          v-for="video in group.players"
          :id="video.playerId!"
          :key="video.url"
          :title="video.title"
        />
      </div>
      <div
        v-if="group.cards.length"
        class="flex overflow-x-auto gap-5 pb-4 snap-x [&::-webkit-scrollbar]:hidden"
      >
        <VideoCard
          v-for="video in group.cards"
          :key="video.url"
          :url="video.url"
          :title="video.title"
          :thumbnail="video.thumbnail"
          duration=""
          :date="null"
        />
      </div>
    </section>
  </div>
</template>
