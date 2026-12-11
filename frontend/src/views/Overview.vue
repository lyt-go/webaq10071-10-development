<template>
  <section class="page">
    <header class="page-head">
      <div>
        <h2>运营概览</h2>
        <p class="page-desc">汇总各业务模块的关键指标，先看总量再看异常。</p>
      </div>
      <div class="page-actions">
        <button class="btn share-entry-btn" type="button" data-testid="open-share-center" @click="shareCenterOpen = true">
          <svg class="share-entry-icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
            <path fill="currentColor" d="M10.6 13.4a1 1 0 0 0 1.4 0l3.5-3.5a1 1 0 1 0-1.4-1.4l-3.5 3.5a1 1 0 0 0 0 1.4Zm-3.9 3.9 2.1-2.1a1 1 0 0 1 1.4 1.4l-2.1 2.1a3.5 3.5 0 0 1-5-5l3-3a3.5 3.5 0 0 1 4.9 0l.7.7a1 1 0 1 1-1.4 1.4l-.7-.7a1.5 1.5 0 0 0-2.1 0l-3 3a1.5 1.5 0 0 0 2.1 2.1Zm12.9-11.2a3.5 3.5 0 0 1 0 5l-3 3a3.5 3.5 0 0 1-4.9 0l-.7-.7a1 1 0 1 1 1.4-1.4l.7.7a1.5 1.5 0 0 0 2.1 0l3-3a1.5 1.5 0 0 0 0-2.1 1.5 1.5 0 0 0-2.1 0l-2.1 2.1a1 1 0 1 1-1.4-1.4l2.1-2.1a3.5 3.5 0 0 1 4.9 0Z"/>
          </svg>
          公开分享性能报告
        </button>
        <button class="btn primary" type="button" @click="refresh">重新统计</button>
        <button class="btn" type="button" @click="downloadJson">导出JSON</button>
        <button class="btn" type="button" @click="downloadCsv">导出CSV</button>
      </div>
    </header>
    <div class="stat-row">
      <article v-for="card in cards" :key="card.label" class="stat-card">
        <span class="stat-label">{{ card.label }}</span>
        <strong class="stat-value">{{ card.value }}</strong>
      </article>
    </div>
    <table class="data-table">
      <thead>
        <tr><th>业务模块</th><th>记录总数</th><th>待处理</th><th>异常量</th><th>健康度</th></tr>
      </thead>
      <tbody>
        <tr v-for="row in moduleRows" :key="row.name">
          <td>{{ row.name }}</td>
          <td>{{ row.created }}</td>
          <td>{{ row.pending }}</td>
          <td>{{ row.abnormal }}</td>
          <td>
            <span :class="healthClass(row)">{{ healthLabel(row) }}</span>
          </td>
        </tr>
      </tbody>
    </table>
    <h3 style="margin-top:24px;">跨模块页面聚合</h3>
    <table class="data-table" v-if="pageAggregations.length > 0">
      <thead>
        <tr>
          <th>页面路径</th>
          <th>加载序列</th>
          <th>TTFB均值</th>
          <th>FCP均值</th>
          <th>LCP均值</th>
          <th>TTI均值</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="agg in pageAggregations" :key="agg.pagePath">
          <td>{{ agg.pagePath }}</td>
          <td>{{ agg.timelineCount }}</td>
          <td>{{ agg.ttfbAvg }}ms</td>
          <td>{{ agg.fcpAvg }}ms</td>
          <td>{{ agg.lcpAvg }}ms</td>
          <td>{{ agg.ttiAvg }}ms</td>
        </tr>
      </tbody>
    </table>
    <footer class="page-foot">
      <span>数据保存在本机浏览器里，换浏览器或清缓存会回到示例数据</span>
    </footer>

    <div v-if="shareCenterOpen" class="modal-backdrop share-modal-backdrop" data-testid="share-center-modal" @click.self="shareCenterOpen = false">
      <div class="modal share-modal" role="dialog" aria-modal="true" aria-label="公开分享性能报告">
        <button class="modal-close" type="button" aria-label="关闭分享中心" data-testid="close-share-center" @click="shareCenterOpen = false">×</button>
        <ShareCenter />
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'

import {
  loadOverview,
  aggregateByPagePath,
  type PageLoadAggregation,
  downloadAllJson,
  downloadCrossModuleCsv,
} from '@/api/local-service'
import type { OverviewResult } from '@/data/types'
import ShareCenter from '@/views/ShareCenter.vue'

const shareCenterOpen = ref(false)

const cards = ref<OverviewResult['cards']>([])
const moduleRows = ref<OverviewResult['modules']>([])
const pageAggregations = ref<PageLoadAggregation[]>([])

function refresh() {
  const payload = loadOverview()
  cards.value = payload.cards
  moduleRows.value = payload.modules
  try {
    pageAggregations.value = aggregateByPagePath()
  } catch {
    pageAggregations.value = []
  }
}

function healthClass(row: { pending: number; abnormal: number }): string {
  if (row.abnormal > 0) return 'fail-tag'
  if (row.pending > 2) return 'warn-tag'
  return 'pass-tag'
}

function healthLabel(row: { pending: number; abnormal: number }): string {
  if (row.abnormal > 0) return '异常'
  if (row.pending > 2) return '待处理'
  return '正常'
}

function downloadJson() {
  try { downloadAllJson() } catch { /* noop */ }
}

function downloadCsv() {
  try { downloadCrossModuleCsv() } catch { /* noop */ }
}

onMounted(refresh)
</script>