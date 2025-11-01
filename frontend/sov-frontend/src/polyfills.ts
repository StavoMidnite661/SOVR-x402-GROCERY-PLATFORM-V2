// Polyfills for Node.js modules in browser environment
import { Buffer } from 'buffer'
import process from 'process'

// Make Buffer and process available globally
declare global {
  interface Window {
    Buffer: typeof Buffer
    process: typeof process
    global: typeof globalThis
  }
}

window.Buffer = Buffer
window.process = process
window.global = window

export { Buffer, process }
