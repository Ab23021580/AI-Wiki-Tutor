import { defineConfig } from 'wxt';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'AI Wiki Tutor',
    description:
      'Local-first knowledge builder that expands seed inputs across multiple web AIs into a verified, linked encyclopedia.',
    key: 'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAtRiL+KfbTlvjDL0BpJvVxItdVqHt5rgqwd3LT1L648j+hSt/j5ItLogUY6J9iKRPCR8bVSJrU5kIrcSCoG76gqOVuSkCVVxk4a5M1cTRwPxGqDd2aSfN6+raaVZk2tQM3OIMnGotFuKy+ZTCzNhI4xjPttWOpHQvohUN53y883ewOXPLcEblp7Gm8v9vaIx8clVgjNFopV0k7IcZZw5Ao60moya5crIaJLl3rUbXJQE1zhXUTppC0w1zLEOD4b7V8Nm69vz0IeC/vVEpIoWvUM0d5H4MpmabtpM856MEjYsA9f9POlrf1SjC76eBLx6qxAzM4i9E+620H/PnzqWUxwIDAQAB',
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
