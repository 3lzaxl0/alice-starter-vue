<script setup lang="ts">
import { ref } from 'vue'
import { User, Key, LogIn } from 'lucide-vue-next'
import { AliceButton, AliceFlex, AliceInput, AliceNote } from '@shared/alice-ui'

const props = defineProps<{
  loading?: boolean
  error?: string
}>()

const emit = defineEmits<{
  (e: 'submit', data: { user: string; pass: string }): void
}>()

const user = ref('')
const pass = ref('')

function submit() {
  if (!user.value.trim() || !pass.value || props.loading) return
  emit('submit', { user: user.value.trim(), pass: pass.value })
}
</script>

<template>
  <form @submit.prevent="submit">
    <AliceFlex direction="col" gap="md" expanded>
      <AliceInput
        id="user"
        v-model="user"
        label="Usuario o documento"
        placeholder="12345678"
        :icon="User"
        required
        autocomplete="username"
      />

      <AliceInput
        id="pass"
        v-model="pass"
        label="Contraseña"
        type="password"
        placeholder="••••••••"
        :icon="Key"
        required
        autocomplete="current-password"
      />

      <AliceNote v-if="error" variant="danger" :show-quotes="false">
        {{ error }}
      </AliceNote>

      <AliceButton
        type="submit"
        :loading="loading"
        :disabled="loading || !user.trim() || !pass"
        :icon="LogIn"
        expanded
      >
        {{ loading ? 'Verificando...' : 'Iniciar sesión' }}
      </AliceButton>
    </AliceFlex>
  </form>
</template>
