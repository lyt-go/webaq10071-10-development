import { createRouter, createWebHistory } from 'vue-router'

import Overview from '@/views/Overview.vue'
import WorkbenchView from '@/views/WorkbenchView.vue'
import ShareCenter from '@/views/ShareCenter.vue'
import PublicShareView from '@/views/PublicShareView.vue'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'overview', component: Overview },
    // 公开分享：发布人管理中心（也可由运营概览弹窗进入）与接收人公开预览入口。
    { path: '/share', name: 'share-center', component: ShareCenter },
    {
      path: '/share/:token',
      name: 'public-share',
      component: PublicShareView,
      meta: { public: true },
    },
    { path: '/:moduleKey', name: 'module', component: WorkbenchView, props: true },
  ],
})

export default router
