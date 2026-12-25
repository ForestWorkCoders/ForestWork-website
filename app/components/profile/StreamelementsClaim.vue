<script setup lang="ts">
// Owner-only tile in the Details card: claim the old StreamElements coins once (#499, WL39c).
// The server reads the member's linked Twitch account itself; the browser sends nothing and never learns the name or id.
// Nothing is shown unless there is something to claim (or was claimed, or needs an admin): no link or no match renders no markup at all.
interface Claim { status: 'claimable' | 'claimed' | 'already_claimed' | 'no_link' | 'no_match' | 'conflict', coins: number | null, balance: number | null }

const emit = defineEmits<{ claimed: [balance: number] }>()

const claim = ref<Claim | null>(null)
const resultEl = ref<HTMLElement | null>(null)
const busy = ref(false)
const errorText = ref('')
const fmt = (n: number | null) => (n ?? 0).toLocaleString('en-US')

async function load() {
  try {
    claim.value = await $fetch<Claim>('/api/members/me/streamelements-claim')
  } catch {
    claim.value = null // a failed check is the same as nothing to claim: the Details card stays as it was
  }
}

async function submit() {
  if (busy.value) return
  busy.value = true
  errorText.value = ''
  try {
    const res = await $fetch<Claim>('/api/members/me/streamelements-claim', { method: 'POST' })
    claim.value = res
    if (res.status === 'claimed' && res.balance !== null) emit('claimed', res.balance)
    if (res.status === 'claimed') {
      await nextTick() // the button is gone: keep keyboard focus on the result instead of losing it to BODY
      resultEl.value?.focus()
    }
  } catch (err) {
    const code = (err as { statusCode?: number }).statusCode
    if (code === 403 || code === 404 || code === 409) return void (await load()) // the state changed under us: show what is true now
    errorText.value = '領取失敗，請稍後再試 · That did not work, try again'
  } finally {
    busy.value = false
  }
}

onMounted(load)
const shown = computed(() => ['claimable', 'claimed', 'already_claimed', 'conflict'].includes(claim.value?.status ?? ''))
</script>

<template>
  <div
    v-if="shown && claim"
    class="rounded-lg border border-default bg-elevated p-3"
    data-testid="se-claim"
  >
    <div
      v-if="claim.status === 'claimable'"
      class="flex flex-wrap items-center gap-3"
    >
      <div class="min-w-0 flex-1">
        <p class="text-xs font-semibold text-muted">
          舊 StreamElements 點數 · Old StreamElements points
        </p>
        <p
          class="mt-1 font-mono text-sm"
          data-testid="se-claim-amount"
        >
          {{ fmt(claim.coins) }} 林間幣
        </p>
      </div>
      <UButton
        class="min-h-11"
        :loading="busy"
        label="領取 · Claim"
        data-testid="se-claim-button"
        @click="submit"
      />
    </div>

    <div
      v-else
      ref="resultEl"
      tabindex="-1"
      role="status"
      aria-live="polite"
      data-testid="se-claim-result"
    >
      <p class="text-xs font-semibold text-muted">
        舊 StreamElements 點數 · Old StreamElements points
      </p>
      <p
        v-if="claim.status === 'claimed'"
        class="mt-1 text-sm"
      >
        已領取 · Claimed <span class="font-mono">+{{ fmt(claim.coins) }}</span> 林間幣
      </p>
      <p
        v-else-if="claim.status === 'conflict'"
        class="mt-1 text-sm"
      >
        找不到可領取的點數，請聯絡 EaglePB2 · We could not match your old points automatically, please ask EaglePB2
      </p>
      <p
        v-else
        class="mt-1 text-sm"
      >
        已領取過 · Already claimed <span class="font-mono">{{ fmt(claim.coins) }}</span> 林間幣
      </p>
    </div>

    <p
      v-if="errorText"
      role="alert"
      class="mt-2 text-sm text-error-800 dark:text-error"
    >
      {{ errorText }}
    </p>
  </div>
</template>
