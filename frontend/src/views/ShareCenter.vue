<template>
  <div class="share-center" data-testid="share-center">
    <div class="share-intro">
      <p class="share-intro-title">公开分享性能报告</p>
      <p class="share-intro-desc">
        完整 JSON 导出会把浏览器里所有模块、所有页面的登记一并带走；这里改为<b>按页面逐页批准</b>生成公开报告：
        接收人只能看到并领取你勾选的页面，即使两个页面使用同名资源也不会跨页合并。撤回某个页面后，
        原入口的授权版本立即变更，旧版本领取会被拦截并记入审计。
      </p>
    </div>

    <section class="share-block share-create-block">
      <header class="share-block-head">
        <h3>① 选择本次批准的页面</h3>
        <div class="share-select-actions">
          <button class="link" type="button" data-testid="select-all-pages" @click="selectAllPages">全选</button>
          <span class="share-dot">·</span>
          <button class="link" type="button" data-testid="clear-pages" @click="selectedPaths = []">清空</button>
          <span class="share-dot">·</span>
          <button class="link" type="button" data-testid="reload-catalog" @click="loadCatalog">重新读取登记</button>
        </div>
      </header>

      <div v-if="pages.length === 0" class="empty-state share-empty">
        没有从「加载序列」登记中发现任何页面，请先在工作台登记页面数据（或写入包含「页面路径」的登记）。
      </div>
      <div v-else class="share-page-catalog" data-testid="share-page-catalog">
        <label
          v-for="page in pages"
          :key="page.pagePath"
          class="share-page-option"
          :class="{ selected: selectedPaths.includes(page.pagePath) }"
          :data-testid="'share-page-option'"
          :data-page-path="page.pagePath"
        >
          <input
            type="checkbox"
            class="share-page-checkbox"
            :checked="selectedPaths.includes(page.pagePath)"
            :data-testid="'share-page-checkbox'"
            @change="togglePage(page.pagePath)"
          />
          <span class="share-page-body">
            <span class="share-page-path-line">
              <span class="share-page-path">{{ page.pagePath }}</span>
              <span v-if="page.sameNameResources.length > 0" class="same-name-badge" :title="`与其他页面同名资源：${page.sameNameResources.join('、')}`">
                同名资源 {{ page.sameNameResources.length }} 个
              </span>
            </span>
            <span class="share-page-meta">
              登记 <b data-testid="catalog-count">{{ page.entryCount }}</b> 条
              · 传输总量 <b data-testid="catalog-transfer">{{ page.transferText }}</b>
              <template v-if="page.transferField">（口径字段：{{ page.transferField }}）</template>
            </span>
            <span v-if="page.sameNameResources.length > 0" class="share-page-resources">
              同名资源示例：{{ page.sameNameResources.slice(0, 4).join('、') }}{{ page.sameNameResources.length > 4 ? ' 等' : '' }}
            </span>
          </span>
        </label>
      </div>

      <div class="share-create-form">
        <label class="share-title-field">
          <span>报告标题</span>
          <input
            v-model="title"
            type="text"
            maxlength="60"
            placeholder="例如：A/B 两页性能复盘报告"
            data-testid="share-title-input"
          />
        </label>
        <button class="btn primary share-create-btn" type="button" data-testid="create-share" :disabled="creating" @click="onCreate">
          {{ creating ? '生成中…' : '生成公开分享报告' }}
        </button>
      </div>
      <p class="share-feedback" :class="feedbackKind" data-testid="share-feedback" role="status">{{ feedback }}</p>
      <p class="share-hint">
        勾选两个页面即按 A、B 两页生成一份报告；只勾选一个页面（如 A）即可只批准 A。
        生成后会得到固定公开入口，接收人在公开预览中看到「可领取」状态，领取时下载与预览口径一致的 JSON。
      </p>
      <div class="share-demo-row">
        <button class="btn ghost share-demo-btn" type="button" data-testid="seed-ab-demo" @click="onSeedDemo">
          载入 A/B 演练数据（两页各 500 条、含同名资源）
        </button>
        <span class="share-demo-note">仅覆盖「加载序列」模块，用于本地验收撤回与核对流程</span>
      </div>
    </section>

    <section class="share-block">
      <header class="share-block-head">
        <h3>② 我的分享入口</h3>
        <button class="btn ghost" type="button" data-testid="refresh-shares" @click="loadAll">刷新</button>
      </header>

      <div v-if="shares.length === 0" class="empty-state share-empty" data-testid="share-list-empty">
        还没有公开分享报告。在上方勾选页面并生成后，入口会出现在这里。
      </div>

      <article
        v-for="share in shares"
        :key="share.token"
        class="share-card"
        data-testid="share-card"
        :data-token="share.token"
        :data-status="share.status"
      >
        <header class="share-card-head">
          <div class="share-card-title">
            <h4 data-testid="share-card-title">{{ share.title }}</h4>
            <span class="share-token">令牌 {{ share.token }}</span>
          </div>
          <div class="share-card-tags">
            <span class="share-status-tag" :class="shareStatusClass(share.status)" data-testid="share-status">
              {{ shareStatusLabel(share.status) }}
            </span>
            <span class="version-tag" data-testid="share-version">授权版本 v{{ share.currentVersion }}</span>
          </div>
        </header>

        <div class="share-link-row">
          <input class="share-link-input" readonly :value="publicUrl(share.token)" data-testid="share-link" aria-label="公开分享链接" />
          <button class="btn" type="button" :data-testid="'copy-link-' + share.token" @click="copyLink(share.token)">
            {{ copiedToken === share.token ? '已复制' : '复制链接' }}
          </button>
          <a class="btn primary" :href="publicUrl(share.token)" target="_blank" rel="noopener" data-testid="open-public-preview">
            打开公开预览
          </a>
          <button class="btn ghost danger-ghost" type="button" :data-testid="'close-share-' + share.token" @click="onClose(share)">
            关闭入口
          </button>
        </div>

        <div class="share-grant-table-wrap">
          <table class="data-table share-grant-table">
            <thead>
              <tr><th>批准页面</th><th>授权状态</th><th>登记条数</th><th>传输总量</th><th>版本</th><th>操作</th></tr>
            </thead>
            <tbody>
              <tr
                v-for="grant in share.pages"
                :key="grant.pagePath"
                :data-testid="'share-grant'"
                :data-page-path="grant.pagePath"
                :data-grant-status="grant.status"
              >
                <td class="share-grant-path">{{ grant.pagePath }}</td>
                <td>
                  <span :class="grant.status === 'approved' ? 'pass-tag' : 'fail-tag'" data-testid="grant-status">
                    {{ grant.status === 'approved' ? '已授权（可领取）' : '已撤回' }}
                  </span>
                  <div v-if="grant.revokedAt" class="share-revoke-time">撤回于 {{ formatDateTime(grant.revokedAt) }}</div>
                </td>
                <td>{{ grant.entryCount }}</td>
                <td>{{ grant.transferText }}</td>
                <td>
                  <span v-for="rev in share.revisions" :key="rev.version" class="rev-page-chip" :title="rev.reason">
                    v{{ rev.version }}含{{ rev.pagePaths.includes(grant.pagePath) ? '本页' : '—' }}
                  </span>
                </td>
                <td class="row-actions">
                  <template v-if="grant.status === 'approved' && share.status === 'active'">
                    <button
                      v-if="confirmingKey !== revokeKey(share.token, grant.pagePath)"
                      class="link danger-link"
                      type="button"
                      :data-testid="'revoke-page'"
                      :data-page-path="grant.pagePath"
                      @click="beginRevoke(share.token, grant.pagePath)"
                    >
                      撤回该页
                    </button>
                    <span v-else class="revoke-confirm">
                      <span>确认撤回「{{ grant.pagePath }}」？</span>
                      <button class="link danger-link" type="button" :data-testid="'confirm-revoke-page'" @click="confirmRevoke(share.token, grant.pagePath)">确认撤回</button>
                      <button class="link" type="button" @click="confirmingKey = null">取消</button>
                    </span>
                  </template>
                  <span v-else class="share-muted">—</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <details class="share-revisions" data-testid="share-revisions">
          <summary>授权版本历史（{{ share.revisions.length }} 个版本）</summary>
          <ol class="revision-list">
            <li v-for="rev in [...share.revisions].reverse()" :key="rev.version" class="revision-item" :data-testid="'share-revision'" :data-version="rev.version">
              <div class="revision-head">
                <b>v{{ rev.version }}</b>
                <span>{{ formatDateTime(rev.createdAt) }}</span>
                <span class="revision-scope">范围：{{ rev.pagePaths.length ? rev.pagePaths.join('、') : '空' }}</span>
                <span class="revision-totals">{{ rev.totalEntryCount }} 条 / {{ formatBytes(rev.totalTransferBytes) }}</span>
              </div>
              <p class="revision-reason">{{ rev.reason }}</p>
            </li>
          </ol>
        </details>
      </article>
    </section>

    <section class="share-block share-audit-block" data-testid="share-audit">
      <header class="share-block-head">
        <h3>③ 领取与权限审计（失败结果也可查回）</h3>
        <button class="btn ghost" type="button" data-testid="refresh-audit" @click="loadEvents">刷新审计</button>
      </header>
      <div v-if="events.length === 0" class="empty-state share-empty" data-testid="audit-empty">
        暂无分享操作与领取记录。接收人打开预览、领取成功或按旧版本领取失败后，都会在这里留痕。
      </div>
      <div v-else class="audit-list">
        <article
          v-for="event in events"
          :key="event.id"
          class="audit-item"
          :data-testid="'share-event'"
          :data-kind="event.kind"
          :data-outcome="event.outcome ?? ''"
        >
          <div class="audit-head">
            <span class="audit-tag" :class="eventTagClass(event)">{{ eventTagLabel(event) }}</span>
            <span class="audit-time">{{ formatDateTime(event.at) }}</span>
            <span v-if="event.shareTitle" class="audit-share">{{ event.shareTitle }}（{{ event.shareToken }}）</span>
          </div>
          <p class="audit-message">{{ event.message }}</p>
          <div v-if="event.fileName || event.entryCount !== undefined" class="audit-meta">
            <template v-if="event.entryCount !== undefined">条数 {{ event.entryCount }}</template>
            <template v-if="event.transferBytes !== undefined"> · 传输 {{ formatBytes(event.transferBytes) }}</template>
            <template v-if="event.fileName"> · 文件 {{ event.fileName }}</template>
          </div>
        </article>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'

import { discoverSharePages, formatBytes, publicShareUrl, type SharePageInfo } from '@/share/catalog'
import { seedAbDemoData } from '@/share/demo'
import { formatDateTime } from '@/share/format'
import {
  EVENTS_STORAGE_KEY,
  SHARES_STORAGE_KEY,
  SHARE_CHANGED_EVENT,
  closeShare,
  createShare,
  listEvents,
  listShares,
  revokeSharePage,
} from '@/share/store'
import type { ShareEvent, ShareRecord } from '@/share/types'

const pages = ref<SharePageInfo[]>([])
const selectedPaths = ref<string[]>([])
const title = ref('')
const creating = ref(false)
const feedback = ref('')
const feedbackKind = ref<'info' | 'error' | 'success'>('info')

const shares = ref<ShareRecord[]>([])
const events = ref<ShareEvent[]>([])
const copiedToken = ref<string | null>(null)
const confirmingKey = ref<string | null>(null)

function loadCatalog() {
  pages.value = discoverSharePages()
  // 保留仍然存在的勾选；首次默认全选。
  if (selectedPaths.value.length === 0) {
    selectedPaths.value = pages.value.map((page) => page.pagePath)
  } else {
    const existing = new Set(pages.value.map((page) => page.pagePath))
    selectedPaths.value = selectedPaths.value.filter((path) => existing.has(path))
  }
}

function loadShares() {
  shares.value = listShares()
}

function loadEvents() {
  events.value = listEvents()
}

function loadAll() {
  loadCatalog()
  loadShares()
  loadEvents()
}

function togglePage(pagePath: string) {
  if (selectedPaths.value.includes(pagePath)) {
    selectedPaths.value = selectedPaths.value.filter((path) => path !== pagePath)
  } else {
    selectedPaths.value = [...selectedPaths.value, pagePath]
  }
}

function selectAllPages() {
  selectedPaths.value = pages.value.map((page) => page.pagePath)
}

function onSeedDemo() {
  try {
    const result = seedAbDemoData()
    loadCatalog()
    // 演练数据固定勾选 A、B 两页，避免沿用旧页面的勾选。
    selectedPaths.value = [result.pageA, result.pageB]
    setFeedback(
      `已载入演练数据：${result.pageA} ${result.countPerPage} 条（传输 ${formatBytes(result.totalA)}）、${result.pageB} ${result.countPerPage} 条（传输 ${formatBytes(result.totalB)}），两页含同名资源 shared-entry.js。可直接生成 A/B 报告。`,
      'success',
    )
  } catch (error) {
    setFeedback(error instanceof Error ? error.message : '演练数据载入失败', 'error')
  }
}

function setFeedback(message: string, kind: 'info' | 'error' | 'success' = 'info') {
  feedback.value = message
  feedbackKind.value = kind
}

function onCreate() {
  if (selectedPaths.value.length === 0) {
    setFeedback('请至少勾选并批准一个页面。', 'error')
    return
  }
  creating.value = true
  try {
    const record = createShare({ title: title.value || '性能复盘公开报告', pagePaths: selectedPaths.value })
    title.value = ''
    loadShares()
    loadEvents()
    setFeedback(
      `报告已生成：${record.title}，授权版本 v${record.currentVersion}，批准页面 ${record.pages.filter((p) => p.status === 'approved').map((p) => p.pagePath).join('、')}。公开入口已就绪，接收人打开链接即可看到「可领取」状态。`,
      'success',
    )
  } catch (error) {
    setFeedback(error instanceof Error ? error.message : '生成失败', 'error')
  } finally {
    creating.value = false
  }
}

function publicUrl(token: string): string {
  return publicShareUrl(token)
}

async function copyLink(token: string) {
  const url = publicShareUrl(token)
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(url)
    } else {
      const textarea = document.createElement('textarea')
      textarea.value = url
      textarea.style.position = 'fixed'
      textarea.style.opacity = '0'
      document.body.appendChild(textarea)
      textarea.select()
      document.execCommand('copy')
      document.body.removeChild(textarea)
    }
    copiedToken.value = token
    window.setTimeout(() => {
      if (copiedToken.value === token) copiedToken.value = null
    }, 2000)
  } catch {
    setFeedback('复制失败，请手动选择链接输入框内容复制。', 'error')
  }
}

function revokeKey(token: string, pagePath: string): string {
  return `${token}::${pagePath}`
}

function beginRevoke(token: string, pagePath: string) {
  confirmingKey.value = revokeKey(token, pagePath)
}

function confirmRevoke(token: string, pagePath: string) {
  try {
    revokeSharePage(token, pagePath)
    confirmingKey.value = null
    loadShares()
    loadEvents()
    setFeedback(`已撤回页面「${pagePath}」：原入口授权版本已升级，旧版本领取将被拦截并记录；当前入口仅保留仍有效页面。`, 'success')
  } catch (error) {
    setFeedback(error instanceof Error ? error.message : '撤回失败', 'error')
    confirmingKey.value = null
  }
}

function onClose(share: ShareRecord) {
  if (!window.confirm(`确定关闭分享入口「${share.title}」吗？关闭后接收人将无法领取。`)) return
  try {
    closeShare(share.token)
    loadShares()
    loadEvents()
    setFeedback('分享入口已关闭。', 'info')
  } catch (error) {
    setFeedback(error instanceof Error ? error.message : '关闭失败', 'error')
  }
}

function shareStatusLabel(status: ShareRecord['status']): string {
  if (status === 'active') return '进行中 · 可领取'
  if (status === 'revoked') return '范围已撤回 · 失效'
  return '已关闭'
}

function shareStatusClass(status: ShareRecord['status']): string {
  if (status === 'active') return 'pass-tag'
  if (status === 'revoked') return 'fail-tag'
  return 'warn-tag'
}

function eventTagLabel(event: ShareEvent): string {
  if (event.kind === 'create') return '生成报告'
  if (event.kind === 'revoke-page') return '撤回页面'
  if (event.kind === 'close') return '关闭入口'
  if (event.kind === 'claim-ok') return '领取成功'
  if (event.kind === 'claim-fail') {
    if (event.outcome === 'rejected-version') return '领取失败 · 版本变更'
    if (event.outcome === 'rejected-page-revoked') return '领取失败 · 页面已撤回'
    if (event.outcome === 'not-found') return '领取失败 · 入口不存在'
    if (event.outcome === 'download-failed') return '领取失败 · 下载异常'
    return '领取失败'
  }
  return event.kind
}

function eventTagClass(event: ShareEvent): string {
  if (event.kind === 'claim-ok') return 'pass-tag'
  if (event.kind === 'claim-fail') return 'fail-tag'
  if (event.kind === 'revoke-page') return 'warn-tag'
  return 'share-tag-info'
}

// 接收人在其他页签领取 / 撤回后，发布人面板通过 storage 事件与自定义事件自动刷新审计。
function onStorage(event: StorageEvent) {
  if (event.key === SHARES_STORAGE_KEY || event.key === EVENTS_STORAGE_KEY) loadAll()
}
function onShareChanged() {
  loadShares()
  loadEvents()
}
function onWindowFocus() {
  loadShares()
  loadEvents()
}

onMounted(() => {
  loadAll()
  window.addEventListener('storage', onStorage)
  window.addEventListener(SHARE_CHANGED_EVENT, onShareChanged)
  window.addEventListener('focus', onWindowFocus)
})

onUnmounted(() => {
  window.removeEventListener('storage', onStorage)
  window.removeEventListener(SHARE_CHANGED_EVENT, onShareChanged)
  window.removeEventListener('focus', onWindowFocus)
})
</script>
