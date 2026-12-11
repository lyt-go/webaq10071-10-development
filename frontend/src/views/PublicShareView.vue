<template>
  <div class="public-share-page" data-testid="public-share">
    <div class="public-shell">
      <div v-if="!record" class="public-missing" data-testid="share-not-found">
        <div class="public-missing-card">
          <h1>公开分享入口不可用</h1>
          <p>该链接没有对应的分享报告，可能已被发布人删除，或链接不完整。请向发布人核对最新的公开入口。</p>
          <RouterLink class="btn primary" to="/">返回运营概览</RouterLink>
        </div>
      </div>

      <template v-else>
        <header class="public-header">
          <div class="public-header-text">
            <p class="public-eyebrow">公开分享 · 性能报告（接收人视图）</p>
            <h1 data-testid="public-title">{{ record.title }}</h1>
            <p class="public-subline">
              入口令牌 <code>{{ record.token }}</code>
              · 你正在查看授权版本 <b data-testid="public-version">v{{ viewVersion }}</b>
              <span v-if="isStale">（页面打开时的版本）</span>
              · 入口更新于 {{ formatDateTime(record.updatedAt) }}
            </p>
          </div>
          <span class="public-status-pill" :class="statusClass" data-testid="public-status">{{ statusLabel }}</span>
        </header>

        <div v-if="isStale" class="public-banner warn" data-testid="version-banner" role="status">
          <div>
            <b>授权范围已变更：</b>发布人已把该入口更新到 <b>v{{ record.currentVersion }}</b>
            （撤回了部分页面）。本页仍展示你打开时的 v{{ viewVersion }} 范围；按当前入口领取时会进行版本校验。
          </div>
          <button class="btn" type="button" data-testid="refresh-preview" @click="refreshToLatest">刷新到最新版本</button>
        </div>

        <div v-if="claimError" class="public-alert error" data-testid="claim-error" role="alert">
          <h2>照原入口领取未通过</h2>
          <p data-testid="claim-error-message">{{ claimError.message }}</p>
          <div class="public-alert-actions">
            <button class="btn primary" type="button" data-testid="claim-latest" @click="claimLatest">
              领取最新版本（仅仍有效页面）
            </button>
            <button class="btn" type="button" data-testid="retry-claim" @click="claimAll">按当前预览版本重试</button>
            <button class="btn ghost" type="button" @click="refreshToLatest">刷新预览</button>
          </div>
          <p class="public-audit-note">本次失败的领取结果已记录到发布人的分享审计中，可按入口令牌查回。</p>
        </div>

        <div v-if="claimSuccess" class="public-alert success" data-testid="claim-success" role="status">
          <h2>领取成功</h2>
          <p>{{ claimSuccess }}</p>
        </div>

        <section class="public-summary" data-testid="public-summary">
          <article class="public-stat-card">
            <span>获准页面</span>
            <strong data-testid="summary-page-count">{{ previewPages.length }}</strong>
          </article>
          <article class="public-stat-card">
            <span>登记条数合计</span>
            <strong data-testid="summary-entry-count">{{ totalEntryCount }}</strong>
          </article>
          <article class="public-stat-card">
            <span>传输总量合计</span>
            <strong data-testid="summary-transfer" :data-transfer-bytes="totalTransferBytes">{{ totalTransferText }}</strong>
          </article>
          <article class="public-stat-card">
            <span>授权版本</span>
            <strong>v{{ viewVersion }}</strong>
          </article>
        </section>

        <p class="public-verify-hint" data-testid="verify-hint">
          核对口径：每个页面的「登记条数」「传输总量」与下方全部明细、以及领取到的 JSON 文件中的
          <code>summary</code> / <code>pages[].entryCount</code> / <code>pages[].transferBytes</code> 完全一致。
          已撤回页面不会出现在预览明细、累计数或下载文件中。
        </p>

        <section
          v-for="page in previewPages"
          :key="page.pagePath"
          class="public-page-block"
          data-testid="public-page-block"
          :data-page-path="page.pagePath"
        >
          <header class="public-page-head">
            <div class="public-page-head-text">
              <h2 data-testid="public-page-path">{{ page.pagePath }}</h2>
              <p class="public-page-metrics">
                登记条数 <b data-testid="page-entry-count" :data-count="page.entryCount">{{ page.entryCount }}</b>
                · 传输总量 <b data-testid="page-transfer-total" :data-transfer-bytes="page.transferBytes">{{ page.transferText }}</b>
                <template v-if="page.transferField"> · 计量字段「{{ page.transferField }}」</template>
              </p>
              <p v-if="page.sameNameResources.length > 0" class="public-same-name">
                本页含同名资源 {{ page.sameNameResources.length }} 个（{{ page.sameNameResources.slice(0, 4).join('、') }}{{ page.sameNameResources.length > 4 ? ' 等' : '' }}），
                均按本页路径独立计量，不与其他页面合并。
              </p>
            </div>
            <button
              class="btn primary"
              type="button"
              data-testid="claim-page"
              :data-page-path="page.pagePath"
              :disabled="claiming"
              @click="claimOne(page.pagePath)"
            >
              领取本页明细
            </button>
          </header>

          <div class="table-scroll public-detail-scroll">
            <table class="data-table public-detail-table" data-testid="public-detail-table">
              <thead>
                <tr>
                  <th v-for="column in columnsOf(page)" :key="column">{{ column }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in page.rows" :key="rowKey(row)" data-testid="public-detail-row">
                  <td v-for="column in columnsOf(page)" :key="column">{{ formatCell(row[column]) }}</td>
                </tr>
                <tr v-if="page.rows.length === 0">
                  <td :colspan="columnsOf(page).length" class="empty-state">该页面暂无可展示明细</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p class="public-detail-foot">下表为该页面全部 {{ page.entryCount }} 条登记明细，与下载文件中的 <code>pages[].rows</code> 逐行对应。</p>
        </section>

        <footer class="public-claim-bar">
          <div class="public-claim-bar-text">
            <p class="public-claim-title">领取完整报告文件（JSON）</p>
            <p class="public-claim-desc">
              文件仅包含当前版本 v{{ viewVersion }} 下获准的 {{ previewPages.length }} 个页面、{{ totalEntryCount }} 条明细，
              传输总量 {{ totalTransferText }}；不含任何已撤回页面的内容或累计数。
            </p>
            <p v-if="record.status === 'revoked'" class="error-text" data-testid="whole-share-revoked">
              该分享的全部页面均已被发布人撤回，原报告已失效；请通过发布人提供的新入口领取仍有效页面。
            </p>
          </div>
          <button
            class="btn primary public-claim-main"
            type="button"
            data-testid="claim-report"
            :disabled="claiming || previewPages.length === 0"
            @click="claimAll"
          >
            {{ claiming ? '正在生成并下载…' : `领取报告（v${viewVersion} · ${totalEntryCount} 条）` }}
          </button>
        </footer>

        <p class="public-footer-note">本页面为公开分享预览，数据口径来自发布人浏览器中的本地登记层；授权变更以发布人最新版本为准。</p>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRoute } from 'vue-router'

import { discoverSharePages, formatBytes, type SharePageInfo } from '@/share/catalog'
import { formatDateTime } from '@/share/format'
import { EVENTS_STORAGE_KEY, SHARES_STORAGE_KEY, SHARE_CHANGED_EVENT, claimShare, getShare } from '@/share/store'
import type { EntryRow } from '@/data/types'
import type { ClaimResult, ShareRecord } from '@/share/types'

const route = useRoute()
const token = computed(() => String(route.params.token ?? ''))

const record = ref<ShareRecord | null>(null)
/** 预览所基于的授权版本（页面打开 / 刷新时锁定），领取时作为 expectedVersion 校验。 */
const viewVersion = ref(1)
const claimError = ref<ClaimResult | null>(null)
const claimSuccess = ref('')
const claiming = ref(false)

function loadFromStore(lockVersion = true) {
  const rec = getShare(token.value)
  record.value = rec
  if (lockVersion) viewVersion.value = rec?.currentVersion ?? 1
  claimError.value = null
  claimSuccess.value = ''
}

const revision = computed(() => {
  const rec = record.value
  if (!rec) return null
  return rec.revisions.find((rev) => rev.version === viewVersion.value)
    ?? rec.revisions[rec.revisions.length - 1]
    ?? null
})

const previewPages = computed<SharePageInfo[]>(() => {
  const rev = revision.value
  if (!rev) return []
  const catalog = new Map(discoverSharePages().map((page) => [page.pagePath, page]))
  return rev.pagePaths.map((pagePath) => {
    const info = catalog.get(pagePath)
    if (info) return info
    // 极端情况下本地登记已被重置：保留口径骨架，明细为空，绝不跨页面补数据。
    return {
      pagePath,
      rows: [],
      entryCount: rev.pages.find((p) => p.pagePath === pagePath)?.entryCount ?? 0,
      transferBytes: rev.pages.find((p) => p.pagePath === pagePath)?.transferBytes ?? 0,
      transferField: rev.pages.find((p) => p.pagePath === pagePath)?.transferField ?? null,
      transferText: rev.pages.find((p) => p.pagePath === pagePath)?.transferText ?? formatBytes(0),
      resourceNames: [],
      sameNameResources: [],
    }
  })
})

const totalEntryCount = computed(() => previewPages.value.reduce((sum, page) => sum + page.entryCount, 0))
const totalTransferBytes = computed(() => previewPages.value.reduce((sum, page) => sum + page.transferBytes, 0))
const totalTransferText = computed(() => formatBytes(totalTransferBytes.value))
const isStale = computed(() => !!record.value && viewVersion.value !== record.value.currentVersion)

const statusLabel = computed(() => {
  if (!record.value) return ''
  if (record.value.status === 'revoked') return '原报告已失效'
  if (record.value.status === 'closed') return '入口已关闭'
  if (isStale.value) return `授权已更新至 v${record.value.currentVersion}`
  return '可领取'
})

const statusClass = computed(() => {
  if (!record.value) return ''
  if (record.value.status === 'active' && !isStale.value) return 'is-claimable'
  if (record.value.status === 'revoked' || record.value.status === 'closed') return 'is-dead'
  return 'is-stale'
})

function columnsOf(page: SharePageInfo): string[] {
  const columns: string[] = []
  for (const row of page.rows) {
    for (const key of Object.keys(row)) {
      if (!columns.includes(key)) columns.push(key)
    }
  }
  return columns
}

function rowKey(row: EntryRow): string | number {
  return row.id !== undefined ? String(row.id) : JSON.stringify(row).slice(0, 80)
}

function formatCell(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—'
  if (typeof value === 'boolean') return value ? '是' : '否'
  return String(value)
}

function applyClaimResult(result: ClaimResult) {
  record.value = getShare(token.value)
  if (result.ok) {
    claimError.value = null
    const summary = result.report?.summary
    claimSuccess.value = summary
      ? `已下载 ${result.fileName}：${summary.pageCount} 个页面、${summary.entryCount} 条明细，传输总量 ${summary.transferText}。请用文件内明细与本预览逐行核对。`
      : '报告已开始下载。'
  } else {
    claimSuccess.value = ''
    claimError.value = result
  }
}

function claimAll() {
  if (claiming.value) return
  claiming.value = true
  try {
    const result = claimShare(token.value, {
      expectedVersion: viewVersion.value,
      channel: 'original-entry',
    })
    applyClaimResult(result)
  } finally {
    claiming.value = false
  }
}

function claimOne(pagePath: string) {
  if (claiming.value) return
  claiming.value = true
  try {
    const result = claimShare(token.value, {
      expectedVersion: viewVersion.value,
      pagePath,
      channel: 'page-preview',
    })
    applyClaimResult(result)
  } finally {
    claiming.value = false
  }
}

function claimLatest() {
  if (!record.value) return
  viewVersion.value = record.value.currentVersion
  claimError.value = null
  claiming.value = true
  try {
    const result = claimShare(token.value, {
      expectedVersion: record.value.currentVersion,
      channel: 'original-entry-latest',
    })
    applyClaimResult(result)
  } finally {
    claiming.value = false
  }
}

function refreshToLatest() {
  loadFromStore(true)
}

// 发布人在其他页签撤回页面时，同步最新记录用于提示；viewVersion 保持锁定以保留版本校验语义。
function onStorage(event: StorageEvent) {
  if (event.key === SHARES_STORAGE_KEY || event.key === EVENTS_STORAGE_KEY) {
    const rec = getShare(token.value)
    if (rec) record.value = rec
  }
}
function onShareChanged() {
  const rec = getShare(token.value)
  if (rec) record.value = rec
}

onMounted(() => {
  loadFromStore(true)
  window.addEventListener('storage', onStorage)
  window.addEventListener(SHARE_CHANGED_EVENT, onShareChanged)
})

onUnmounted(() => {
  window.removeEventListener('storage', onStorage)
  window.removeEventListener(SHARE_CHANGED_EVENT, onShareChanged)
})
</script>
