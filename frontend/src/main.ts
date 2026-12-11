import { createApp } from 'vue'

import App from './App.vue'
import router from './router'
import { installShareApi } from './share/store'
import './styles/global.css'

installShareApi()

const app = createApp(App)
app.use(router)
app.mount('#app')
