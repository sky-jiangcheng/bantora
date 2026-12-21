/// <reference types="vite/client" />

/**
 * Vite 资源模块的类型声明。
 *
 * TypeScript 7 起，纯副作用导入（如 `import './styles.css'`）也要求能解析到
 * 模块声明，否则报 TS2882。vite/client 已声明常见资源类型；这里补一条 CSS
 * 兜底，保证 `import './xxx.css'` 在 strict 模式下通过。
 */
declare module '*.css';
