<script setup lang="ts">
import { computed } from 'vue'
import { useSlideContext } from '@slidev/client'

const { $page } = useSlideContext()
const no = computed(() => String($page.value).padStart(2, '0'))
</script>

<template>
  <div class="slidev-layout bare">
    <slot />
    <span class="slide-no" aria-hidden="true">{{ no }}</span>
  </div>
</template>
