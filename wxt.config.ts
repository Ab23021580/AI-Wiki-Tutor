import { defineConfig } from 'wxt';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'AI Wiki Tutor',
    description:
      'Local-first knowledge builder that expands seed inputs across multiple web AIs into a verified, linked encyclopedia.',
    permissions: ['storage', 'tabs'],
    host_permissions: [
      'https://zh.wikipedia.org/*',
      'https://en.wikipedia.org/*',
    ],
  },
  vite: () => ({
    plugins: [tailwindcss()],
  }),
});
