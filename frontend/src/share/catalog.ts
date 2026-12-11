import { allRows } from '@/data/local-store'
import type { EntryRow } from '@/data/types'
import type { SharePageManifest, ShareReportFile, ShareReportPage } from './types'

// ========== 页面发现与口径计算 ==========

/** 页面路径字段的候选名（按优先级）。 */
const PAGE_FIELD_CANDIDATES = ['页面路径', '页面地址', '页面', 'pagePath', 'page_path', 'page', 'path']

/** 传输总量字段的精确候选名（按优先级）。 */
const TRANSFER_FIELD_EXACT = [
  '传输总量', '传输字节', '传输字节数', '传输大小', '传输体积', '传输量',
  '资源传输量', '页面传输总量', '总传输字节', '传输总字节', '字节总数', '总字节数',
  '字节数', '资源大小', '文件大小', '体积', '大小(字节)', '大小（字节）', '大小',
  'transferBytes', 'transferSize', 'transferredBytes', 'transfer_length',
  'bytesTransferred', 'byteSize', 'sizeBytes', 'payloadBytes', 'bytes', 'byte',
  'size', 'transfer',
]

/** 资源名字段候选名。 */
const RESOURCE_FIELD_CANDIDATES = [
  '资源名称', '资源路径', '资源URL', '资源地址', '资源', '请求资源', '资源名',
  'resourceName', 'resource', 'resourceUrl', 'url', 'URL', '请求URL', '加载来源',
]

const TIME_LIKE_KEY = /(时刻|耗时|毫秒|延迟|时长|时间|捕获|date|time|ms|次序|顺序|序号|次数|计数|id|编号|版本|状态|优先级|占比|长任务)/i

function normalizeKey(key: string): string {
  return key.trim()
}

/** 解析带单位或千分位的体积值；纯数字按字节处理。 */
export function parseByteValue(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.max(0, Math.round(value))
  if (value === null || value === undefined) return 0
  const raw = String(value).trim().replace(/,/g, '')
  if (!raw) return 0
  const match = raw.match(/(-?\d+(?:\.\d+)?)\s*(B|KB|KiB|MB|MiB|GB|GiB|TB|TiB)?/i)
  if (!match) return 0
  const num = Number.parseFloat(match[1])
  if (!Number.isFinite(num)) return 0
  const unit = (match[2] ?? 'B').toUpperCase()
  let factor = 1
  if (unit === 'KB' || unit === 'KIB') factor = 1024
  else if (unit === 'MB' || unit === 'MIB') factor = 1024 ** 2
  else if (unit === 'GB' || unit === 'GIB') factor = 1024 ** 3
  else if (unit === 'TB' || unit === 'TIB') factor = 1024 ** 4
  return Math.max(0, Math.round(num * factor))
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let value = bytes
  let unitIndex = 0
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024
    unitIndex += 1
  }
  const digits = unitIndex === 0 ? 0 : value >= 100 ? 0 : value >= 10 ? 1 : 2
  return `${value.toFixed(digits)} ${units[unitIndex]}`
}

function firstPresentKey(row: EntryRow, candidates: string[]): string | null {
  for (const candidate of candidates) {
    if (row[candidate] !== undefined && row[candidate] !== null && String(row[candidate]).trim() !== '') {
      return candidate
    }
  }
  // 模糊匹配一次
  const keys = Object.keys(row)
  for (const candidate of candidates) {
    const hit = keys.find((key) => normalizeKey(key).toLowerCase() === candidate.toLowerCase())
    if (hit) return hit
  }
  return null
}

function transferFieldRank(key: string): number {
  const k = normalizeKey(key)
  const exactIndex = TRANSFER_FIELD_EXACT.findIndex((candidate) => candidate.toLowerCase() === k.toLowerCase())
  if (exactIndex >= 0) return 1000 - exactIndex
  if (TIME_LIKE_KEY.test(k)) return 0
  if (/(传输|传送|收发|字节|流量|transfer|byte)/i.test(k)) return 600
  if (/(体积|大小|size)/i.test(k)) return 400
  return 0
}

/** 在一组同页面明细中选出最可信的传输总量字段。 */
export function detectTransferField(rows: EntryRow[]): string | null {
  if (rows.length === 0) return null
  const scores = new Map<string, number>()
  for (const row of rows) {
    for (const key of Object.keys(row)) {
      const rank = transferFieldRank(key)
      if (rank <= 0) continue
      const parsed = parseByteValue(row[key])
      // 字段值至少要能解析成非负数字；全 0 也保留（可能确实为 0），但要求字段存在数字形态
      const looksNumeric = typeof row[key] === 'number' || /^-?[\d.,]+\s*[a-z]*$/i.test(String(row[key]).trim())
      if (!looksNumeric) continue
      scores.set(key, (scores.get(key) ?? 0) + rank)
      if (parsed > 0) scores.set(`${key}::nonzero`, (scores.get(`${key}::nonzero`) ?? 0) + 1)
    }
  }
  let best: { key: string; score: number } | null = null
  for (const [key, score] of scores.entries()) {
    if (key.endsWith('::nonzero')) continue
    if (!best || score > best.score) best = { key, score }
  }
  return best?.key ?? null
}

function detectResourceField(rows: EntryRow[]): string | null {
  return firstPresentKey(rows[0] ?? {}, RESOURCE_FIELD_CANDIDATES)
    ?? (rows[0] ? Object.keys(rows[0]).find((key) => /(资源|resource|url|路径)/i.test(key)) ?? null : null)
}

export interface SharePageInfo extends SharePageManifest {
  rows: EntryRow[]
}

function pageFieldOf(rows: EntryRow[]): string {
  const key = firstPresentKey(rows[0] ?? {}, PAGE_FIELD_CANDIDATES) ?? '页面路径'
  return key
}

/**
 * 从浏览器本地登记数据中发现可分享的页面分组。
 * 以「加载序列」(timeline) 的页面路径为页面权威来源——运营概览的跨页面聚合也以此为准。
 */
export function discoverSharePages(source?: Record<string, EntryRow[]>): SharePageInfo[] {
  const data = source ?? allRows()
  const timelineRows = data.timeline ?? []
  const pageKey = pageFieldOf(timelineRows)

  const groups = new Map<string, EntryRow[]>()
  for (const row of timelineRows) {
    const path = String(row[pageKey] ?? '').trim() || '未命名页面'
    if (!groups.has(path)) groups.set(path, [])
    groups.get(path)!.push(row)
  }

  const infos: SharePageInfo[] = []
  for (const [pagePath, rows] of groups) {
    const transferField = detectTransferField(rows)
    const transferBytes = transferField
      ? rows.reduce((sum, row) => sum + parseByteValue(row[transferField]), 0)
      : 0
    const resourceField = detectResourceField(rows)
    const resourceNames = resourceField
      ? Array.from(new Set(
          rows
            .map((row) => String(row[resourceField] ?? '').trim())
            .filter((name) => name !== ''),
        )).sort()
      : []
    infos.push({
      pagePath,
      rows,
      entryCount: rows.length,
      transferBytes,
      transferField,
      transferText: formatBytes(transferBytes),
      resourceNames,
      sameNameResources: [],
    })
  }

  // 跨页面同名资源：只做提示，绝不据此合并授权范围。
  const nameOwners = new Map<string, Set<string>>()
  for (const info of infos) {
    for (const name of info.resourceNames) {
      if (!nameOwners.has(name)) nameOwners.set(name, new Set())
      nameOwners.get(name)!.add(info.pagePath)
    }
  }
  for (const info of infos) {
    info.sameNameResources = info.resourceNames
      .filter((name) => (nameOwners.get(name)?.size ?? 0) > 1)
      .sort()
  }

  return infos.sort((a, b) => a.pagePath.localeCompare(b.pagePath, 'zh-CN'))
}

/** 按页面路径取当前明细（找不到时返回空数组，保证已撤回页面不会被带进报告）。 */
export function rowsForPages(pagePaths: string[], source?: Record<string, EntryRow[]>): EntryRow[][] {
  const all = discoverSharePages(source)
  const byPath = new Map(all.map((page) => [page.pagePath, page]))
  return pagePaths.map((path) => byPath.get(path)?.rows ?? [])
}

/** 依据当前获准页面构建可下载的报告文件（只含这些页面）。 */
export function buildShareReport(params: {
  token: string
  title: string
  version: number
  channel?: string
  pagePaths: string[]
  generatedAt?: string
  source?: Record<string, EntryRow[]>
}): ShareReportFile {
  const pages = discoverSharePages(params.source)
  const byPath = new Map(pages.map((page) => [page.pagePath, page]))
  const reportPages: ShareReportPage[] = []
  for (const pagePath of params.pagePaths) {
    const info = byPath.get(pagePath)
    if (!info) continue // 权限已变更 / 数据缺失：绝不写入该页面
    reportPages.push({
      pagePath: info.pagePath,
      entryCount: info.entryCount,
      transferBytes: info.transferBytes,
      transferField: info.transferField,
      transferText: info.transferText,
      resourceNames: info.resourceNames,
      sameNameResources: info.sameNameResources,
      resourceCount: info.resourceNames.length,
      rows: info.rows.map((row) => ({ ...row })),
      // 中文核对别名（与英文字段同值，明细同时挂在「明细」下）。
      页面路径: info.pagePath,
      登记条数: info.entryCount,
      传输总量字节: info.transferBytes,
      传输总量: info.transferText,
      计量字段: info.transferField,
      明细: info.rows.map((row) => ({ ...row })),
    })
  }
  const transferBytes = reportPages.reduce((sum, page) => sum + page.transferBytes, 0)
  const entryCount = reportPages.reduce((sum, page) => sum + page.entryCount, 0)
  const transferField = reportPages.find((page) => page.transferField)?.transferField ?? null
  return {
    reportType: 'public-share-performance-report',
    schemaVersion: 1,
    shareToken: params.token,
    title: params.title,
    authorizationVersion: params.version,
    generatedAt: params.generatedAt ?? new Date().toISOString(),
    channel: params.channel ?? 'public-entry',
    summary: {
      pageCount: reportPages.length,
      entryCount,
      transferBytes,
      transferText: formatBytes(transferBytes),
      transferField,
    },
    pages: reportPages,
    报告类型: '公开分享性能报告',
    报告标题: params.title,
    授权版本: params.version,
    生成时间: params.generatedAt ?? new Date().toISOString(),
    核对汇总: {
      页面数: reportPages.length,
      登记条数: entryCount,
      传输总量字节: transferBytes,
      传输总量: formatBytes(transferBytes),
      计量字段: transferField,
    },
  }
}

export function reportFileName(token: string, version: number): string {
  const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19)
  return `public-share-report-${token}-v${version}-${stamp}.json`
}

/** 在浏览器里触发 Blob 下载。 */
export function downloadReportFile(report: ShareReportFile, fileName: string): void {
  const json = JSON.stringify(report, null, 2)
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = fileName
  document.body.appendChild(anchor)
  anchor.click()
  document.body.removeChild(anchor)
  // 给浏览器一点时间取用 URL，再回收。
  window.setTimeout(() => URL.revokeObjectURL(url), 4000)
}

/** 生成公开入口 URL（优先使用当前 origin）。 */
export function publicShareUrl(token: string): string {
  if (typeof window === 'undefined') return `/share/${token}`
  return `${window.location.origin}/share/${token}`
}
