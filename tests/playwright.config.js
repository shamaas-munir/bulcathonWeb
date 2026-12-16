// @ts-check
const { defineConfig, devices } = require('@playwright/test');

const PORT = 4173;
const BASE_URL = `http://localhost:${PORT}`;

// Headless Chromium needs SwiftShader to give Three.js a WebGL context.
const webglArgs = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];

module.exports = defineConfig({
  testDir: './specs',
  outputDir: 'test-results',
  timeout: 120_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  // The game is timer-driven and the 3D scenes render with SwiftShader (CPU), so keep parallelism modest.
  workers: process.env.PW_WORKERS ? Number(process.env.PW_WORKERS) : 2,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  use: {
    baseURL: BASE_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    // SwiftShader WebGL frames can take ~300ms on a busy CPU, which slows every action.
    actionTimeout: 20_000,
    navigationTimeout: 30_000,
    launchOptions: { args: webglArgs },
  },
  webServer: {
    // Serves the game (the parent folder) statically, no caching.
    command: `npx http-server .. -p ${PORT} -s -c-1`,
    url: BASE_URL,
    reuseExistingServer: true,
    timeout: 30_000,
  },
  projects: [
    {
      name: 'desktop',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1280, height: 800 },
        launchOptions: { args: webglArgs },
      },
    },
    {
      name: 'mobile',
      use: {
        ...devices['Pixel 5'],
        viewport: { width: 360, height: 740 },
        screen: { width: 360, height: 740 },
        hasTouch: true,
        isMobile: true,
        launchOptions: { args: webglArgs },
      },
    },
  ],
});
