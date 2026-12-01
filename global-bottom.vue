<script setup lang="ts">
// Lives outside the slide <TransitionGroup>, so it is mounted once and
// survives navigation. CubeField watches the slide number itself.
// In print/export mode it also tags <html> so each page paints its own
// background (Chrome's PDF output drops the html background here).
import { onMounted, watchEffect } from 'vue'
import { useNav } from '@slidev/client'
import CubeField from './components/CubeField.vue'

const { isPrintMode } = useNav()
watchEffect(() => {
  if (typeof document !== 'undefined')
    document.documentElement.classList.toggle('is-print', isPrintMode.value)
})

// PDF links: in print mode, every web address shown as text on a slide
// (source tags) becomes
// a real link, so the exported PDF is clickable. Runs a few times while the
// slides finish rendering; text already inside a link is left alone.
const URL_RE = /(?:https?:\/\/)?(?:[a-z0-9-]+\.)+(?:ai|com|io|app|org|net|dev|eu|co|cloud)\b(?:\/[^\s·,;()"“”'’\]<>]*)?/gi
function linkify() {
  document.querySelectorAll('.slidev-page').forEach((page) => {
    const walker = document.createTreeWalker(page, NodeFilter.SHOW_TEXT)
    const hits: Text[] = []
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement
      if (!el || el.closest('a, svg, script, style, textarea, button'))
        continue
      URL_RE.lastIndex = 0
      if (URL_RE.test(n.nodeValue ?? ''))
        hits.push(n as Text)
    }
    for (const node of hits) {
      const text = node.nodeValue ?? ''
      const frag = document.createDocumentFragment()
      let at = 0
      URL_RE.lastIndex = 0
      for (let m = URL_RE.exec(text); m; m = URL_RE.exec(text)) {
        let url = m[0].replace(/[.:]+$/, '')
        if (!url.includes('.'))
          continue
        frag.append(text.slice(at, m.index))
        const a = document.createElement('a')
        a.href = /^https?:/.test(url) ? url : `https://${url}`
        a.textContent = url
        a.className = 'pdf-link'
        frag.append(a)
        at = m.index + url.length
        url = ''
      }
      frag.append(text.slice(at))
      node.replaceWith(frag)
    }
  })
}
onMounted(() => {
  if (!isPrintMode.value)
    return
  for (const ms of [600, 1600, 2800])
    setTimeout(linkify, ms)
})
</script>

<template>
  <CubeField />
</template>
