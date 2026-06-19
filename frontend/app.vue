<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import {
  useScan, SAMPLE, SEV_ORDER, SEV_RANK, SEV_LABEL, sevColor, sevSoft,
  type ScanResult,
} from '~/composables/useScan'

const { runScan } = useScan()

const screen = ref<'launch' | 'dashboard'>('launch')
const launch = ref<'idle' | 'running' | 'error'>('idle')
const target = ref('')  // blank -> backend scans its configured SCAN_TARGET (env-correct)
const runningTarget = ref('')
const errorMsg = ref('')
const data = ref<ScanResult | null>(null)

// ---- live scan progress (driven by the backend job poll) ----
const phase = ref('queued')
const percent = ref(0)
const PHASE_LABEL: Record<string, string> = {
  queued: 'Queued',
  spidering: 'Spidering target',
  passive: 'Passive scan',
  judging: 'Judging findings',
  storing: 'Storing report',
  done: 'Done',
}
const PHASE_ORDER = ['spidering', 'passive', 'judging', 'storing']
const PHASE_DONE_AT: Record<string, number> = { spidering: 55, passive: 80, judging: 95, storing: 100 }
function phaseReached(st: string) { return percent.value >= (PHASE_DONE_AT[st] ?? 100) }

const canRun = computed(() => target.value.trim().length > 0)

async function onRunScan() {
  const t = target.value.trim()
  if (!t) return  // feature: a target is required — never run a scan on an empty box
  runningTarget.value = t
  launch.value = 'running'
  phase.value = 'queued'
  percent.value = 0
  try {
    data.value = await runScan(t, (p) => { phase.value = p.phase; percent.value = p.percent })
    screen.value = 'dashboard'
    launch.value = 'idle'
  } catch (e: any) {
    errorMsg.value = e?.message || String(e)
    launch.value = 'error'
  }
}
function viewSample() { data.value = SAMPLE; screen.value = 'dashboard' }
function reset() { screen.value = 'launch'; launch.value = 'idle'; data.value = null; detailPos.value = null }

function agentStyle(which: 'scanner' | 'judge') {
  const active = which === 'scanner'
    ? ['queued', 'spidering', 'passive'].includes(phase.value)
    : ['judging', 'storing'].includes(phase.value)
  return active ? { borderColor: 'var(--accent-line)', boxShadow: '0 0 0 1px var(--accent-line)' } : { opacity: 0.55 }
}

// ---- dashboard state ----
const activeSev = ref<string[]>([])
const search = ref('')
const hideFP = ref(false)
const sortKey = ref('severity')
const sortDir = ref<'asc' | 'desc'>('asc')

const counts = computed(() => {
  const c: Record<string, number> = { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0, INFO: 0 }
  ;(data.value?.findings || []).forEach((f) => { c[f.severity] = (c[f.severity] || 0) + 1 })
  return c
})
const shortLoc = computed(() => {
  const l = data.value?.meta?.location || ''
  const parts = l.split('/')
  return parts.length > 2 ? '…/' + parts.slice(-2).join('/') : l
})

const visibleFindings = computed(() => {
  let list = (data.value?.findings || []).slice()
  if (activeSev.value.length) list = list.filter((f) => activeSev.value.includes(f.severity))
  if (hideFP.value) list = list.filter((f) => !f.false_positive)
  const q = search.value.trim().toLowerCase()
  if (q) list = list.filter((f) => f.type.toLowerCase().includes(q) || f.location.toLowerCase().includes(q))
  const dir = sortDir.value === 'asc' ? 1 : -1
  list.sort((a, b) => {
    let av: any, bv: any
    if (sortKey.value === 'severity') { av = SEV_RANK[a.severity]; bv = SEV_RANK[b.severity] }
    else if (sortKey.value === 'confidence') { av = a.confidence; bv = b.confidence }
    else { av = String((a as any)[sortKey.value] || '').toLowerCase(); bv = String((b as any)[sortKey.value] || '').toLowerCase() }
    return av < bv ? -dir : av > bv ? dir : 0
  })
  return list
})

function toggleSeverity(sev: string) {
  const i = activeSev.value.indexOf(sev)
  if (i >= 0) activeSev.value.splice(i, 1)
  else activeSev.value.push(sev)
}
function setSort(key: string) {
  if (sortKey.value === key) sortDir.value = sortDir.value === 'asc' ? 'desc' : 'asc'
  else { sortKey.value = key; sortDir.value = key === 'confidence' ? 'desc' : 'asc' }
}
function sortArrow(key: string) { return sortKey.value === key ? (sortDir.value === 'asc' ? '↑' : '↓') : '' }

// ---- detail slide-over ----
const detailPos = ref<number | null>(null)
const showRaw = ref(false)
const copied = ref(false)
const cur = computed(() => (detailPos.value === null ? ({} as any) : visibleFindings.value[detailPos.value] || ({} as any)))
function openDetail(pos: number) { detailPos.value = pos; showRaw.value = false; copied.value = false }
function closeDetail() { detailPos.value = null }
function move(d: number) {
  if (detailPos.value === null) return
  const n = visibleFindings.value.length
  if (!n) return
  detailPos.value = (detailPos.value + d + n) % n
  showRaw.value = false; copied.value = false
}
function copyFix() {
  navigator.clipboard?.writeText(cur.value.suggested_fix || '').then(() => {
    copied.value = true
    setTimeout(() => (copied.value = false), 1500)
  })
}
function onKey(e: KeyboardEvent) {
  if (detailPos.value === null) return
  if (e.key === 'Escape') closeDetail()
  else if (e.key === 'ArrowDown') { e.preventDefault(); move(1) }
  else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1) }
}
onMounted(() => window.addEventListener('keydown', onKey))
onUnmounted(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <div>
    <!-- Top bar -->
    <header class="sticky top-0 z-10 flex items-center justify-between px-6 h-14 panel" style="border-left:0;border-right:0;border-top:0">
      <div class="flex items-center gap-2.5">
        <div class="w-7 h-7 rounded-md flex items-center justify-center" style="background:var(--accent-soft);border:1px solid var(--accent-line)">
          <span class="accent text-lg leading-none">◈</span>
        </div>
        <span class="font-semibold tracking-tight">Pensure</span>
        <span class="text-faint text-sm">/ vulnerability scanner</span>
      </div>
      <button v-if="screen === 'dashboard'" @click="reset" class="btn-ghost text-sm px-3 py-1.5 rounded-md">New scan</button>
    </header>

    <!-- LAUNCHER -->
    <main v-if="screen === 'launch'" class="max-w-3xl mx-auto px-6 pt-20 pb-24">
      <div v-if="launch !== 'running'">
        <h1 class="text-3xl font-semibold tracking-tight">Point Pensure at a target.</h1>

        <div class="mt-8 panel rounded-xl p-5">
          <label class="text-faint text-xs uppercase tracking-wider">Target URL</label>
          <div class="flex gap-3 mt-2">
            <input v-model="target" @keyup.enter="onRunScan" class="input flex-1 rounded-lg px-4 py-3 mono text-sm" placeholder="https://example.com" />
            <button @click="onRunScan" :disabled="!canRun" class="btn-primary rounded-lg px-5 py-3 text-sm whitespace-nowrap" :class="{ 'opacity-40 cursor-not-allowed': !canRun }">Run scan →</button>
          </div>
          <div class="flex items-center justify-between mt-3">
            <p class="text-faint text-xs">Enter the full URL of a target you're authorized to scan — a target is required.</p>
            <button @click="viewSample" class="text-xs text-dim hover:text-white underline underline-offset-2">View sample report</button>
          </div>
        </div>

        <div v-if="launch === 'error'" class="mt-5 rounded-lg px-4 py-3 text-sm" style="background:rgba(251,59,92,.08);border:1px solid rgba(251,59,92,.3)">
          <div class="flex items-start gap-2">
            <span style="color:var(--sev-CRITICAL)">●</span>
            <div>
              <div class="font-medium" style="color:#ffb3c0">Scan failed</div>
              <div class="text-dim mt-1">{{ errorMsg }}</div>
              <button @click="onRunScan" class="btn-ghost text-xs px-3 py-1.5 rounded-md mt-3">Retry</button>
            </div>
          </div>
        </div>
      </div>

      <div v-else class="pt-6">
        <div class="flex items-center gap-3">
          <div class="spinner"></div>
          <h1 class="text-2xl font-semibold tracking-tight">Scanning <span class="mono text-dim text-lg">{{ runningTarget }}</span></h1>
        </div>

        <div class="flex items-center gap-3 mt-8">
          <div class="flex-1 panel rounded-lg px-4 py-3 flex items-center gap-3" :style="agentStyle('scanner')">
            <span>🛰️</span><div><div class="text-sm font-medium">Scanner agent</div><div class="text-faint text-xs">OWASP ZAP</div></div>
          </div>
          <span class="text-faint">→</span>
          <div class="flex-1 panel rounded-lg px-4 py-3 flex items-center gap-3" :style="agentStyle('judge')">
            <span>⚖️</span><div><div class="text-sm font-medium">Judge agent</div><div class="text-faint text-xs">triage + fixes</div></div>
          </div>
        </div>

        <div class="mt-8">
          <div class="flex items-center justify-between mb-2">
            <span class="text-sm text-dim">{{ PHASE_LABEL[phase] || 'Working' }}…</span>
            <span class="text-sm mono accent">{{ percent }}%</span>
          </div>
          <div class="h-2 rounded-full overflow-hidden" style="background:#232833">
            <div class="conf-fill h-full" :style="{ width: percent + '%', transition: 'width .4s ease' }"></div>
          </div>
          <div class="flex flex-wrap gap-x-5 gap-y-1 mt-5 text-xs">
            <span v-for="st in PHASE_ORDER" :key="st" :style="{ color: phaseReached(st) ? 'var(--accent)' : 'var(--text-faint)' }">
              {{ phaseReached(st) ? '✓' : '○' }} {{ PHASE_LABEL[st] }}
            </span>
          </div>
        </div>
        <p class="text-faint text-xs mt-5">Live status, polled from the scanner — the page isn't held open, so it can't hang.</p>
      </div>
    </main>

    <!-- DASHBOARD -->
    <main v-else class="max-w-6xl mx-auto px-6 py-8">
      <div class="flex items-end justify-between flex-wrap gap-3">
        <div>
          <h1 class="text-2xl font-semibold tracking-tight">Findings</h1>
          <p class="text-dim text-sm mt-1">
            <span class="mono">{{ data?.meta.target }}</span>
            · {{ data?.findings.length }} findings
            <span v-if="data?.meta.location" class="text-faint"> · stored at <span class="mono">{{ shortLoc }}</span></span>
          </p>
        </div>
      </div>

      <!-- summary strip -->
      <div class="grid grid-cols-2 md:grid-cols-5 gap-3 mt-6">
        <button v-for="sev in SEV_ORDER" :key="sev" @click="toggleSeverity(sev)"
          class="panel rounded-xl px-4 py-3 text-left transition"
          :style="counts[sev] ? {} : { opacity: 0.45 }">
          <div class="flex items-center justify-between">
            <span class="text-2xl font-semibold" :style="{ color: counts[sev] ? sevColor(sev) : 'var(--text-faint)' }">{{ counts[sev] }}</span>
            <span :style="{ background: sevColor(sev), width: '9px', height: '9px', borderRadius: '999px', display: 'inline-block' }"></span>
          </div>
          <div class="text-xs uppercase tracking-wider mt-1" :style="{ color: activeSev.includes(sev) ? sevColor(sev) : 'var(--text-faint)' }">{{ SEV_LABEL[sev] }}</div>
        </button>
      </div>

      <!-- filters -->
      <div class="flex items-center gap-3 mt-6 flex-wrap">
        <div class="relative flex-1 min-w-[220px]">
          <input v-model="search" class="input w-full rounded-lg pl-9 pr-3 py-2 text-sm" placeholder="Search type or location…" />
          <span class="absolute left-3 top-2.5 text-faint text-sm">⌕</span>
        </div>
        <button v-for="sev in SEV_ORDER" :key="'c' + sev" @click="toggleSeverity(sev)"
          class="chip rounded-full px-3 py-1.5 text-xs" :class="activeSev.includes(sev) ? 'on' : ''"
          :style="activeSev.includes(sev) ? { borderColor: sevColor(sev), background: 'transparent' } : {}">
          {{ SEV_LABEL[sev] }}
        </button>
        <label class="flex items-center gap-2 text-xs text-dim cursor-pointer select-none ml-1">
          <input type="checkbox" v-model="hideFP" /> Hide false positives
        </label>
      </div>

      <!-- table -->
      <div class="panel rounded-xl mt-4 overflow-hidden">
        <table>
          <thead>
            <tr style="border-bottom:1px solid var(--border)">
              <th @click="setSort('severity')">Severity {{ sortArrow('severity') }}</th>
              <th @click="setSort('type')">Type {{ sortArrow('type') }}</th>
              <th @click="setSort('location')">Location {{ sortArrow('location') }}</th>
              <th @click="setSort('confidence')">Confidence {{ sortArrow('confidence') }}</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(f, i) in visibleFindings" :key="f._id" @click="openDetail(i)">
              <td>
                <span class="badge" :style="{ background: sevSoft(f.severity), color: sevColor(f.severity) }">
                  <span class="dot" :style="{ background: sevColor(f.severity) }"></span>{{ SEV_LABEL[f.severity] }}
                </span>
              </td>
              <td class="font-medium">{{ f.type }}</td>
              <td class="mono text-xs text-dim max-w-[280px] truncate">{{ f.location }}</td>
              <td>
                <div class="flex items-center gap-2">
                  <div class="conf-track"><div class="conf-fill" :style="{ width: Math.round(f.confidence * 100) + '%' }"></div></div>
                  <span class="text-xs text-dim tabular-nums">{{ Math.round(f.confidence * 100) }}%</span>
                </div>
              </td>
              <td>
                <span v-if="f.false_positive" class="text-xs px-2 py-0.5 rounded-full" style="background:var(--surface-3);color:var(--text-faint)">false positive</span>
              </td>
            </tr>
            <tr v-if="!visibleFindings.length"><td colspan="5" class="text-center text-faint py-10">No findings match the current filters.</td></tr>
          </tbody>
        </table>
      </div>
    </main>

    <!-- DETAIL SLIDE-OVER -->
    <div v-if="detailPos !== null" class="fixed inset-0 z-20 overlay flex justify-end" @click.self="closeDetail">
      <aside class="slideover w-full max-w-xl h-full overflow-y-auto">
        <div class="sticky top-0 panel px-6 py-4 flex items-start justify-between" style="border-left:0;border-right:0;border-top:0">
          <div class="pr-4">
            <span class="badge" :style="{ background: sevSoft(cur.severity), color: sevColor(cur.severity) }">
              <span class="dot" :style="{ background: sevColor(cur.severity) }"></span>{{ SEV_LABEL[cur.severity] }}
            </span>
            <h2 class="text-xl font-semibold mt-2 tracking-tight">{{ cur.type }}</h2>
            <div class="mono text-xs text-dim mt-1 break-all">{{ cur.location }}</div>
          </div>
          <div class="flex items-center gap-1 shrink-0">
            <button @click="move(-1)" class="btn-ghost w-8 h-8 rounded-md" title="Previous (↑)">↑</button>
            <button @click="move(1)" class="btn-ghost w-8 h-8 rounded-md" title="Next (↓)">↓</button>
            <button @click="closeDetail" class="btn-ghost w-8 h-8 rounded-md" title="Close (Esc)">✕</button>
          </div>
        </div>

        <div class="px-6 py-5 space-y-6">
          <div class="grid grid-cols-3 gap-3">
            <div class="panel rounded-lg px-3 py-2.5">
              <div class="text-faint text-[10px] uppercase tracking-wider">Confidence</div>
              <div class="text-lg font-semibold mt-0.5">{{ Math.round(cur.confidence * 100) }}%</div>
            </div>
            <div class="panel rounded-lg px-3 py-2.5">
              <div class="text-faint text-[10px] uppercase tracking-wider">Verdict</div>
              <div class="text-sm font-semibold mt-1" :style="{ color: cur.false_positive ? 'var(--text-faint)' : sevColor(cur.severity) }">{{ cur.false_positive ? 'False positive' : 'True positive' }}</div>
            </div>
            <div class="panel rounded-lg px-3 py-2.5">
              <div class="text-faint text-[10px] uppercase tracking-wider">Source</div>
              <div class="text-sm font-semibold mt-1">{{ cur.source_tool }}</div>
            </div>
          </div>

          <div v-if="cur.evidence">
            <div class="text-faint text-xs uppercase tracking-wider mb-2">Evidence</div>
            <pre class="mono text-xs panel rounded-lg p-3 overflow-x-auto whitespace-pre-wrap" style="color:#cdd3df">{{ cur.evidence }}</pre>
          </div>

          <div>
            <div class="flex items-center justify-between mb-2">
              <div class="text-xs uppercase tracking-wider accent">Suggested fix</div>
              <button @click="copyFix" class="btn-ghost text-xs px-2.5 py-1 rounded-md">{{ copied ? 'Copied ✓' : 'Copy' }}</button>
            </div>
            <div class="fix-block rounded-lg p-4 text-sm leading-relaxed">{{ cur.suggested_fix }}</div>
          </div>

          <div v-if="cur.rationale">
            <div class="text-faint text-xs uppercase tracking-wider mb-2">Judge's rationale</div>
            <p class="text-sm text-dim leading-relaxed">{{ cur.rationale }}</p>
          </div>

          <div v-if="cur.raw">
            <button @click="showRaw = !showRaw" class="text-faint text-xs uppercase tracking-wider hover:text-dim">{{ showRaw ? '▾' : '▸' }} Raw scanner output</button>
            <pre v-if="showRaw" class="mono text-xs panel rounded-lg p-3 mt-2 overflow-x-auto whitespace-pre-wrap" style="color:#9aa2b1">{{ cur.raw }}</pre>
          </div>
        </div>
      </aside>
    </div>
  </div>
</template>
