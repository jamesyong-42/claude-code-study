/// <reference types="vite/client" />

declare module '*.md?raw' {
  const content: string
  export default content
}

declare module '@research/*?raw' {
  const content: string
  export default content
}
