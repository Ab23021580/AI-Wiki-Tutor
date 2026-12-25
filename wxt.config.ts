import { defineConfig } from 'wxt';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'AI Wiki Tutor',
    description:
      'Local-first knowledge builder that expands seed inputs across multiple web AIs into a verified, linked encyclopedia.',
    permissions: ['storage', 'tabs', 'scripting'],
    host_permissions: [
      'https://chatgpt.com/*',
      'https://claude.ai/*',
      'https://gemini.google.com/*',
      'https://chat.deepseek.com/*',
      'https://chat.qwen.ai/*',
      'https://www.google.com/*',
      'https://zh.wikipedia.org/*',
      'https://en.wikipedia.org/*',
    ],
  },
  vite: () => ({
    plugins: [tailwindcss()],
  }),
});
