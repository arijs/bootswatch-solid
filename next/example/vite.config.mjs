import { bootswatch } from '@arijs/bootswatch-scoped/vite'
import { defineConfig } from 'vite'
import solid from 'vite-plugin-solid'

// BSW_PURGE=0: o mesmo build com o CSS inteiro (é contra ele que o teste compara).
export default defineConfig({
	plugins: [solid(), bootswatch({ variant: 'hashed', disabled: process.env.BSW_PURGE === '0' })],
	build: { outDir: process.env.BSW_OUT ?? 'dist' },
})
