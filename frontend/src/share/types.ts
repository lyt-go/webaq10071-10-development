import type { EntryRow } from '@/data/types'

/**
 * 公开分享性能报告领域模型。
 *
 * 核心约束：授权范围以「页面」为最小批准单位。一份分享报告可以包含多个页面，
 * 发布人可以只批准其中一个页面；撤回某个页面只会让该页面退出当前授权版本，
 * 同一份公开入口（token）保留，但授权版本号递增，旧版本与新版本属于不同授权。
 */

/** 某个页面在一次授权版本中的计量快照（条数 / 传输总量等）。 */
export interface SharePageManifest {
  pagePath: string
  /** 该页面在浏览器登记数据中的明细条数。 */
  entryCount: number
  /** 传输总量（按检测到的体积字段求和，单位：字节）。 */
  transferBytes: number
  /** 实际用于求和的字段名，便于接收人核对口径。 */
  transferField: string | null
  /** 传输总量的可读格式。 */
  transferText: string
  /** 识别到的资源名（可能为空）。 */
  resourceNames: string[]
  /** 与其他页面同名的资源名（仅用于发布人侧提示，不参与跨页合并）。 */
  sameNameResources: string[]
}

export type ShareGrantStatus = 'approved' | 'revoked'

/** 分享报告里某个页面的当前授权状态。 */
export interface SharePageGrant extends SharePageManifest {
  status: ShareGrantStatus
  approvedAt: string
  revokedAt: string | null
  revokeNote: string
}

/** 不可变的授权版本：每次创建 / 撤回页面都生成一个新版本。 */
export interface ShareRevision {
  version: number
  createdAt: string
  reason: string
  /** 该版本仍有效授权的页面路径（有序）。 */
  pagePaths: string[]
  /** 该版本下每个页面的计量快照。 */
  pages: SharePageManifest[]
  totalEntryCount: number
  totalTransferBytes: number
}

export type ShareStatus = 'active' | 'revoked' | 'closed'

export interface ShareRecord {
  /** 公开入口令牌，对应 /share/:token。 */
  token: string
  title: string
  createdAt: string
  updatedAt: string
  status: ShareStatus
  /** 当前授权版本号（从 1 开始）。 */
  currentVersion: number
  /** 各页面的当前授权状态（含已撤回页面，供发布人管理）。 */
  pages: SharePageGrant[]
  /** 全部授权版本，v1 为最初按 A、B 两页生成的版本。 */
  revisions: ShareRevision[]
}

export type ShareEventKind =
  | 'create'
  | 'revoke-page'
  | 'close'
  | 'copy-link'
  | 'open-preview'
  | 'claim-ok'
  | 'claim-fail'

export type ClaimOutcome =
  | 'claimed'
  | 'rejected-version'
  | 'rejected-page-revoked'
  | 'rejected-empty'
  | 'download-failed'
  | 'not-found'

/** 审计事件：领取成功 / 失败、撤回、创建等都落盘，发布人可随时查回。 */
export interface ShareEvent {
  id: string
  at: string
  kind: ShareEventKind
  actor: 'publisher' | 'receiver' | 'system'
  shareToken: string | null
  shareTitle: string | null
  /** 领取类事件的结果。 */
  outcome?: ClaimOutcome
  channel?: string
  /** 领取时接收人实际基于的授权版本。 */
  requestedVersion?: number | null
  /** 服务端最终发放的授权版本。 */
  servedVersion?: number | null
  pagePaths: string[]
  message: string
  fileName?: string
  entryCount?: number
  transferBytes?: number
}

/** 实际下载的报告文件结构（只包含当前获准页面，绝不含已撤回页面的任何数据）。 */
export interface ShareReportFile {
  reportType: 'public-share-performance-report'
  schemaVersion: 1
  shareToken: string
  title: string
  authorizationVersion: number
  generatedAt: string
  channel: string
  summary: {
    pageCount: number
    entryCount: number
    transferBytes: number
    transferText: string
    transferField: string | null
  }
  pages: ShareReportPage[]
  /** 中文核对视图：与上方英文字段同值，方便接收人 / 核对脚本按业务口径核对。 */
  报告类型?: string
  报告标题?: string
  授权版本?: number
  生成时间?: string
  核对汇总?: {
    页面数: number
    登记条数: number
    传输总量字节: number
    传输总量: string
    计量字段: string | null
  }
}

export interface ShareReportPage extends SharePageManifest {
  /** 识别到的资源种类数（resourceNames 的长度）。 */
  resourceCount: number
  /** 该页面的完整登记明细，与浏览器 localStorage 中的实际记录逐行一致。 */
  rows: EntryRow[]
  /** 中文别名，与同对象上的英文字段同值。 */
  页面路径?: string
  登记条数?: number
  传输总量字节?: number
  传输总量?: string
  计量字段?: string | null
  明细?: EntryRow[]
}

export interface ClaimResult {
  ok: boolean
  outcome: ClaimOutcome
  code: string
  message: string
  record: ShareRecord | null
  report: ShareReportFile | null
  fileName: string | null
  event: ShareEvent
}
