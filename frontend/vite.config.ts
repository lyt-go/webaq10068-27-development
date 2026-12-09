import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'

// 纯原生 TS 实现：不再引入 Vue，入口 HTML 直接挂载 main.ts。
// 各页面从本地数据服务读取记录，入口位于 src/api/local-service.ts。
export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    // 关掉自动打开页面：起服务时只打印地址，不拉起浏览器
    open: false,
    strictPort: false,
  },
  build: {
    outDir: 'dist',
    rollupOptions: { input: { app: 'index.html', desk: 'desk.html' } },
    sourcemap: process.env.INTERNAL_DEBUG === '1' ? 'hidden' : false,
  },
})
