import { saveRows } from '@/data/local-store'
import type { EntryRow } from '@/data/types'

/**
 * 内置演练数据：A、B 两个复盘页面各 500 条登记，
 * 两页都使用同名资源 shared-entry.js（传输字节不同），
 * 用于在没有外部播种脚本时直接验收「逐页批准 / 撤回 / 核对」流程。
 * 仅覆盖 timeline 模块，不影响其他模块的示例数据。
 */
export const DEMO_PAGE_A = '/复盘页面/A'
export const DEMO_PAGE_B = '/复盘页面/B'
export const DEMO_ROWS_PER_PAGE = 500
export const DEMO_SHARED_RESOURCE = 'shared-entry.js'

function buildDemoRows(pagePath: string, prefix: string, byteBase: number): EntryRow[] {
  const rows: EntryRow[] = []
  for (let i = 1; i <= DEMO_ROWS_PER_PAGE; i += 1) {
    rows.push({
      id: i,
      status: '已确认',
      pending: false,
      abnormal: false,
      页面路径: pagePath,
      起始时刻: '0',
      就绪时刻: String(900 + i * 3),
      登记编号: `${prefix}-TIME-${String(i).padStart(4, '0')}`,
      负责人: prefix === 'A' ? '复盘负责人甲' : '复盘负责人乙',
      生效版本: 'v2.4.0',
      附注: `${prefix} 页复盘明细 ${prefix}-DEMO-${i}`,
      资源名称: i % 10 === 0 ? DEMO_SHARED_RESOURCE : `${prefix.toLowerCase()}-page-resource-${i}.js`,
      传输字节: byteBase + i * 7,
    })
  }
  return rows
}

export interface SeedDemoResult {
  pageA: string
  pageB: string
  countPerPage: number
  totalA: number
  totalB: number
}

export function seedAbDemoData(): SeedDemoResult {
  const rowsA = buildDemoRows(DEMO_PAGE_A, 'A', 10_000)
  const rowsB = buildDemoRows(DEMO_PAGE_B, 'B', 20_000)
  // 两个页面的 id 空间保持各自从 1 开始也没问题：分享按页面路径分组，报告保留原始行。
  saveRows('timeline', [...rowsA, ...rowsB])
  return {
    pageA: DEMO_PAGE_A,
    pageB: DEMO_PAGE_B,
    countPerPage: DEMO_ROWS_PER_PAGE,
    totalA: rowsA.reduce((sum, row) => sum + Number(row['传输字节'] ?? 0), 0),
    totalB: rowsB.reduce((sum, row) => sum + Number(row['传输字节'] ?? 0), 0),
  }
}
