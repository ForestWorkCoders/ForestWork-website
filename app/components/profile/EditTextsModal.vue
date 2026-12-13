<script setup lang="ts">
// Owner-only editor for the two member-written texts. Limits mirror server/utils/memberText.ts (counted in code points).
const BOND_MAX = 128
const INTRO_MAX = 190

const props = defineProps<{ bondStatus: string | null, intro: string | null }>()
const emit = defineEmits<{ saved: [texts: { bond_status: string | null, intro: string | null }] }>()
const open = defineModel<boolean>('open', { default: false })

const bondText = ref('')
const introText = ref('')
const saving = ref(false)
const errorText = ref('')

// Start from the saved values every time the dialog opens
watch(open, (isOpen) => {
  if (!isOpen) return
  bondText.value = props.bondStatus ?? ''
  introText.value = props.intro ?? ''
  errorText.value = ''
})

const count = (s: string) => [...s].length
const bondOver = computed(() => count(bondText.value) > BOND_MAX)
const introOver = computed(() => count(introText.value) > INTRO_MAX)

async function save() {
  if (bondOver.value || introOver.value) return
  saving.value = true
  errorText.value = ''
  try {
    const texts = await $fetch<{ bond_status: string | null, intro: string | null }>('/api/members/me/profile', {
      method: 'PATCH',
      body: { bond_status: bondText.value, intro: introText.value }
    })
    emit('saved', texts)
    open.value = false
  } catch (err) {
    const e = err as { statusCode?: number, data?: { statusMessage?: string } }
    errorText.value = e.statusCode === 401 ? '請重新登入 · Please sign in again' : (e.data?.statusMessage || '儲存失敗，請稍後再試 · Could not save, try again')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <UModal
    v-model:open="open"
    title="編輯簡介 · Edit profile"
    description="留空會清除該欄位 · Leave a field empty to clear it"
  >
    <template #body>
      <form
        class="space-y-5"
        @submit.prevent="save"
      >
        <UFormField
          label="羈絆 · Bond"
          :error="bondOver ? `超過 ${BOND_MAX} 字上限 · Over the ${BOND_MAX} limit` : undefined"
        >
          <UInput
            v-model="bondText"
            class="w-full"
            data-testid="profile-edit-bond"
          />
          <template #hint>
            <span
              class="font-mono text-xs"
              :class="bondOver ? 'font-bold text-error' : 'text-muted'"
            >{{ count(bondText) }} / {{ BOND_MAX }}</span>
          </template>
        </UFormField>

        <UFormField
          label="簡介 · Intro"
          :error="introOver ? `超過 ${INTRO_MAX} 字上限 · Over the ${INTRO_MAX} limit` : undefined"
        >
          <UTextarea
            v-model="introText"
            class="w-full"
            :rows="4"
            data-testid="profile-edit-intro"
          />
          <template #hint>
            <span
              class="font-mono text-xs"
              :class="introOver ? 'font-bold text-error' : 'text-muted'"
            >{{ count(introText) }} / {{ INTRO_MAX }}</span>
          </template>
        </UFormField>

        <UAlert
          v-if="errorText"
          color="error"
          variant="subtle"
          icon="i-lucide-triangle-alert"
          role="alert"
          :title="errorText"
          data-testid="profile-edit-error"
        />

        <div class="flex justify-end gap-2">
          <UButton
            type="button"
            color="neutral"
            variant="outline"
            class="max-sm:min-h-11"
            label="取消 · Cancel"
            data-testid="profile-edit-cancel"
            @click="open = false"
          />
          <UButton
            type="submit"
            class="max-sm:min-h-11"
            label="儲存 · Save"
            :loading="saving"
            :disabled="bondOver || introOver"
            data-testid="profile-edit-save"
          />
        </div>
      </form>
    </template>
  </UModal>
</template>
