import {
  buildShareReport,
  discoverSharePages,
  downloadReportFile,
  formatBytes,
  reportFileName,
} from './catalog'
import { seedAbDemoData } from './demo'
import type {
  ClaimResult,
  ShareEvent,
  ShareEventKind,
  ShareRecord,
  ShareRevision,
} from './types'

// 公开分享与审计日志都放在浏览器 localStorage：
// 发布人页签与接收人页签同源，可共享同一份授权状态；所有领取成败均追加落盘可查回。
const SHARES_KEY = 'load-timeline:share-reports:v1'
const EVENTS_KEY = 'load-timeline:share-events:v1'

export const SHARES_STORAGE_KEY = SHARES_KEY
export const EVENTS_STORAGE_KEY = EVENTS_KEY
export const SHARE_CHANGED_EVENT = 'load-timeline:share-changed'

function canUseStorage(): boolean {
  return typeof window !== 'undefined' && !!window.localStorage
}

function readJson<T>(key: string, fallback: T): T {
  if (!canUseStorage()) return fallback
  const raw = window.localStorage.getItem(key)
  if (!raw) return fallback
  try {
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

function writeJson(key: string, value: unknown): void {
  if (!canUseStorage()) return
  window.localStorage.setItem(key, JSON.stringify(value))
  // 同文档内的其他组件通过自定义事件即时刷新；跨页签由 storage 事件处理。
  window.dispatchEvent(new CustomEvent(SHARE_CHANGED_EVENT, { detail: { key } }))
}

function makeId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && 'getRandomValues' in crypto
      ? Array.from(crypto.getRandomValues(new Uint8Array(6)))
          .map((b) => b.toString(16).padStart(2, '0'))
          .join('')
      : `${Date.now().toString(16)}${Math.floor(Math.random() * 1e12).toString(16)}`
  return `${prefix}_${Date.now().toString(36)}_${rand}`
}

export function newShareToken(): string {
  const bytes = new Uint8Array(10)
  if (typeof crypto !== 'undefined' && 'getRandomValues' in crypto) {
    crypto.getRandomValues(bytes)
  } else {
    for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256)
  }
  const hex = Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('')
  return `shr_${hex}`
}

// ========== 事件审计 ==========

export function listEvents(shareToken?: string | null): ShareEvent[] {
  const events = readJson<ShareEvent[]>(EVENTS_KEY, [])
  const sorted = [...events].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))
  return shareToken ? sorted.filter((event) => event.shareToken === shareToken) : sorted
}

function appendEvent(input: Omit<ShareEvent, 'id' | 'at'> & { at?: string }): ShareEvent {
  const event: ShareEvent = {
    id: makeId('evt'),
    at: input.at ?? new Date().toISOString(),
    ...input,
  }
  const events = readJson<ShareEvent[]>(EVENTS_KEY, [])
  events.push(event)
  writeJson(EVENTS_KEY, events)
  return event
}

// ========== 分享报告 CRUD ==========

export function listShares(): ShareRecord[] {
  return readJson<ShareRecord[]>(SHARES_KEY, []).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
}

export function getShare(token: string): ShareRecord | null {
  return listShares().find((share) => share.token === token) ?? null
}

function persistShare(record: ShareRecord): ShareRecord {
  const shares = readJson<ShareRecord[]>(SHARES_KEY, [])
  const index = shares.findIndex((share) => share.token === record.token)
  if (index >= 0) shares[index] = record
  else shares.push(record)
  writeJson(SHARES_KEY, shares)
  return record
}

function manifestForPaths(pagePaths: string[]) {
  const pages = discoverSharePages()
  const byPath = new Map(pages.map((page) => [page.pagePath, page]))
  return pagePaths.map((path) => {
    const info = byPath.get(path)
    if (!info) {
      // 数据被重置等极端情况下仍保留范围声明，计量为 0，避免凭空带出其他页面。
      return {
        pagePath: path,
        entryCount: 0,
        transferBytes: 0,
        transferField: null,
        transferText: formatBytes(0),
        resourceNames: [],
        sameNameResources: [],
      }
    }
    return {
      pagePath: info.pagePath,
      entryCount: info.entryCount,
      transferBytes: info.transferBytes,
      transferField: info.transferField,
      transferText: info.transferText,
      resourceNames: info.resourceNames,
      sameNameResources: info.sameNameResources,
    }
  })
}

function buildRevision(
  version: number,
  reason: string,
  pagePaths: string[],
  createdAt: string,
): ShareRevision {
  const pages = manifestForPaths(pagePaths)
  return {
    version,
    createdAt,
    reason,
    pagePaths: [...pagePaths],
    pages,
    totalEntryCount: pages.reduce((sum, page) => sum + page.entryCount, 0),
    totalTransferBytes: pages.reduce((sum, page) => sum + page.transferBytes, 0),
  }
}

export interface CreateShareInput {
  title: string
  pagePaths: string[]
  actor?: 'publisher' | 'system'
}

/** 按选定页面生成一份公开分享报告（v1 授权版本）。 */
export function createShare(input: CreateShareInput): ShareRecord {
  const title = input.title.trim() || '性能复盘公开报告'
  const pagePaths = Array.from(new Set(input.pagePaths.filter((path) => path.trim() !== '')))
  if (pagePaths.length === 0) {
    throw new Error('请至少批准一个页面后再生成公开分享报告')
  }
  const now = new Date().toISOString()
  const token = newShareToken()
  const revision = buildRevision(1, '创建分享报告，按选定页面生成初始授权版本', pagePaths, now)
  const record: ShareRecord = {
    token,
    title,
    createdAt: now,
    updatedAt: now,
    status: 'active',
    currentVersion: 1,
    pages: revision.pages.map((manifest) => ({
      ...manifest,
      status: 'approved',
      approvedAt: now,
      revokedAt: null,
      revokeNote: '',
    })),
    revisions: [revision],
  }
  persistShare(record)
  appendEvent({
    kind: 'create',
    actor: input.actor ?? 'publisher',
    shareToken: token,
    shareTitle: title,
    pagePaths: [...pagePaths],
    message: `创建分享报告「${title}」，初始授权版本 v1，批准页面：${pagePaths.join('、')}（共 ${revision.totalEntryCount} 条，传输总量 ${formatBytes(revision.totalTransferBytes)}）`,
  })
  return record
}

/**
 * 发布人撤回某个页面：该页面退出当前授权范围，授权版本 +1。
 * 同一份公开入口 token 不变；旧版本（含被撤回页面）成为历史授权，
 * 之后接收人基于旧版本的领取会被拒绝并记录，当前版本只含仍有效页面。
 */
export function revokeSharePage(token: string, pagePath: string, note = '发布人撤回该页面授权'): ShareRecord {
  const record = getShare(token)
  if (!record) throw new Error('分享报告不存在或已被删除')
  const grant = record.pages.find((page) => page.pagePath === pagePath)
  if (!grant) throw new Error(`分享范围中没有页面「${pagePath}」`)
  if (grant.status === 'revoked') return record

  const now = new Date().toISOString()
  grant.status = 'revoked'
  grant.revokedAt = now
  grant.revokeNote = note

  const remaining = record.pages.filter((page) => page.status === 'approved').map((page) => page.pagePath)
  const nextVersion = record.currentVersion + 1
  const revision = buildRevision(
    nextVersion,
    `撤回页面「${pagePath}」后，授权范围变更为：${remaining.length ? remaining.join('、') : '无有效页面'}`,
    remaining,
    now,
  )
  record.currentVersion = nextVersion
  record.revisions.push(revision)
  record.updatedAt = now
  if (remaining.length === 0) record.status = 'revoked'
  persistShare(record)

  appendEvent({
    kind: 'revoke-page',
    actor: 'publisher',
    shareToken: token,
    shareTitle: record.title,
    pagePaths: [pagePath, ...remaining],
    message: `发布人撤回页面「${pagePath}」；授权版本由 v${nextVersion - 1} 变更为 v${nextVersion}，当前可领取范围：${remaining.length ? remaining.join('、') : '空（原报告全部失效）'}`,
  })
  return record
}

export function closeShare(token: string): ShareRecord {
  const record = getShare(token)
  if (!record) throw new Error('分享报告不存在或已被删除')
  record.status = 'closed'
  record.updatedAt = new Date().toISOString()
  persistShare(record)
  appendEvent({
    kind: 'close',
    actor: 'publisher',
    shareToken: token,
    shareTitle: record.title,
    pagePaths: record.pages.filter((p) => p.status === 'approved').map((p) => p.pagePath),
    message: `发布人关闭分享入口「${record.title}」，接收人将无法继续领取`,
  })
  return record
}

export function recordShareEvent(
  kind: ShareEventKind,
  detail: {
    token?: string | null
    actor?: ShareEvent['actor']
    pagePaths?: string[]
    message: string
    outcome?: ClaimResult['outcome']
    channel?: string
  },
): ShareEvent {
  const record = detail.token ? getShare(detail.token) : null
  return appendEvent({
    kind,
    actor: detail.actor ?? 'receiver',
    shareToken: detail.token ?? null,
    shareTitle: record?.title ?? null,
    outcome: detail.outcome,
    channel: detail.channel,
    pagePaths: detail.pagePaths ?? [],
    message: detail.message,
  })
}

// ========== 接收人领取（版本化授权校验 + 审计） ==========

export interface ClaimOptions {
  /** 接收人预览页所基于的授权版本；不传则按当前版本领取。 */
  expectedVersion?: number | null
  /** 只领取某个页面（页面级领取）；不传则领取当前全部获准页面。 */
  pagePath?: string | null
  channel?: string
  /** 是否实际触发浏览器下载，默认 true。 */
  triggerDownload?: boolean
}

export function claimShare(token: string, options: ClaimOptions = {}): ClaimResult {
  const channel = options.channel ?? 'public-entry'
  const triggerDownload = options.triggerDownload !== false
  const record = getShare(token)

  const fail = (
    outcome: ClaimResult['outcome'],
    code: string,
    message: string,
    extra: Partial<ShareEvent> = {},
  ): ClaimResult => {
    const event = appendEvent({
      kind: 'claim-fail',
      actor: 'receiver',
      shareToken: token,
      shareTitle: record?.title ?? null,
      outcome,
      channel,
      requestedVersion: options.expectedVersion ?? null,
      servedVersion: record?.currentVersion ?? null,
      pagePaths: options.pagePath ? [options.pagePath] : [],
      message,
      ...extra,
    })
    return { ok: false, outcome, code, message, record, report: null, fileName: null, event }
  }

  if (!record) {
    return fail('not-found', 'SHARE_NOT_FOUND', '公开分享入口不存在，或已被发布人删除；请向发布人核对最新入口。')
  }

  if (record.status === 'closed') {
    return fail(
      'rejected-version',
      'SHARE_CLOSED',
      `分享报告「${record.title}」的入口已被发布人关闭，原入口领取未通过。`,
    )
  }

  // 版本校验：接收人拿着旧版本预览发起领取时，必须按当前授权版本重新确认。
  if (options.expectedVersion !== undefined && options.expectedVersion !== null
      && options.expectedVersion !== record.currentVersion) {
    const currentRevision = record.revisions.find((rev) => rev.version === record.currentVersion)
    const currentScope = currentRevision?.pagePaths ?? record.pages.filter((p) => p.status === 'approved').map((p) => p.pagePath)
    const message = options.pagePath
      ? `你请求领取的页面基于已变更的授权版本 v${options.expectedVersion}；当前版本为 v${record.currentVersion}。请按最新预览重新领取。`
      : `原入口对应的授权版本已由 v${options.expectedVersion} 更新为 v${record.currentVersion}（发布人撤回了部分页面），旧版本授权已失效，不能按原范围领取。当前仍有效页面：${currentScope.length ? currentScope.join('、') : '无'}。`
    return fail('rejected-version', 'AUTHORIZATION_VERSION_CHANGED', message, {
      pagePaths: currentScope,
    })
  }

  // 页面级校验：被撤回的页面绝不能领取。
  let scopePaths: string[]
  if (options.pagePath) {
    const grant = record.pages.find((page) => page.pagePath === options.pagePath)
    if (!grant || grant.status !== 'approved') {
      return fail(
        'rejected-page-revoked',
        'PAGE_NOT_AUTHORIZED',
        `页面「${options.pagePath}」的授权已被发布人撤回，无法从该入口领取其明细与累计数。`,
        { pagePaths: [options.pagePath] },
      )
    }
    scopePaths = [options.pagePath]
  } else {
    scopePaths = record.pages.filter((page) => page.status === 'approved').map((page) => page.pagePath)
  }

  if (scopePaths.length === 0) {
    return fail(
      'rejected-empty',
      'SCOPE_EMPTY',
      '该分享当前没有任何仍有效的页面授权，原报告已全部失效；请联系发布人获取新的分享入口。',
    )
  }

  const report = buildShareReport({
    token: record.token,
    title: record.title,
    version: record.currentVersion,
    channel,
    pagePaths: scopePaths,
  })

  // 双保险：报告里不允许出现范围外页面（buildShareReport 已按路径过滤）。
  if (report.pages.length !== scopePaths.length) {
    return fail(
      'rejected-empty',
      'REPORT_SCOPE_MISMATCH',
      '报告范围与授权范围不一致，本次领取已拦截，请稍后重试或联系发布人。',
      { pagePaths: scopePaths },
    )
  }

  const fileName = reportFileName(record.token, record.currentVersion)
  if (triggerDownload && typeof document !== 'undefined') {
    try {
      downloadReportFile(report, fileName)
    } catch (error) {
      return fail('download-failed', 'DOWNLOAD_FAILED', `报告已生成但浏览器下载失败：${error instanceof Error ? error.message : String(error)}`)
    }
  }

  const totalEntries = report.summary.entryCount
  const totalBytes = report.summary.transferBytes
  const event = appendEvent({
    kind: 'claim-ok',
    actor: 'receiver',
    shareToken: record.token,
    shareTitle: record.title,
    outcome: 'claimed',
    channel,
    requestedVersion: options.expectedVersion ?? record.currentVersion,
    servedVersion: record.currentVersion,
    pagePaths: scopePaths,
    fileName,
    entryCount: totalEntries,
    transferBytes: totalBytes,
    message: `接收人从${channel === 'original-entry' ? '原入口' : '公开入口'}领取成功（授权版本 v${record.currentVersion}）：${scopePaths.join('、')}，共 ${totalEntries} 条明细，传输总量 ${report.summary.transferText}，文件 ${fileName}`,
  })

  return { ok: true, outcome: 'claimed', code: 'OK', message: '领取成功，报告文件已开始下载。', record, report, fileName, event }
}

/** 供控制台 / 自动化核验使用的只读与操作入口。 */
export interface ShareApi {
  listShares: typeof listShares
  getShare: typeof getShare
  listEvents: typeof listEvents
  createShare: typeof createShare
  revokeSharePage: typeof revokeSharePage
  closeShare: typeof closeShare
  claimShare: typeof claimShare
  discoverSharePages: typeof discoverSharePages
  seedAbDemoData: typeof seedAbDemoData
  publicShareUrl: (token: string) => string
}

export function installShareApi(): void {
  if (typeof window === 'undefined') return
  const api: ShareApi = {
    listShares,
    getShare,
    listEvents,
    createShare,
    revokeSharePage,
    closeShare,
    claimShare,
    discoverSharePages,
    seedAbDemoData,
    publicShareUrl: (token: string) => `${window.location.origin}/share/${token}`,
  }
  ;(window as unknown as { __shareApi?: ShareApi }).__shareApi = api
}
