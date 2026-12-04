# Learning Playwright Fundamentals

Hands-on Playwright test automation project in TypeScript. Covers browser automation, locators, assertions, and Playwright Codegen.

- **Playwright Test:** 1.65.2
- **Language:** TypeScript
- **Browsers:** Chromium, Firefox, WebKit

---

## Prerequisites

- [Node.js](https://nodejs.org/) 18 or newer (this project is tested on Node 26)
- npm (bundled with Node.js)
- Any modern OS (Windows, macOS, Linux)

Check your versions:

```bash
node -v
npm -v
```

---

## Installation & Setup

### 1. Clone the repository

```bash
git clone https://github.com/Nikita200524/LearningPlaywrightFundamentals.git
cd LearningPlaywrightFundamentals
```

### 2. Install dependencies

```bash
npm install
```

### 3. Install Playwright browsers

Playwright tests run against real browsers, so the browser binaries must be downloaded once:

```bash
npx playwright install
```

Install a specific browser only:

```bash
npx playwright install chromium
npx playwright install firefox
npx playwright install webkit
```

With OS-level system dependencies (recommended on Linux / CI):

```bash
npx playwright install --with-deps
```

Verify the setup works:

```bash
npx playwright --version
```

---

## Project Structure

```
LearningPlaywrightFundamentals/
├── tests/
│   ├── example.spec.ts       # Basic title + navigation tests
│   └── tta.check.spec.ts     # Login flow test on The Testing Academy app
├── playwright.config.ts      # Test configuration (projects, reporters, options)
├── package.json
├── package-lock.json
└── .gitignore
```

---

## Configuration Overview

`playwright.config.ts` is set up with:

| Setting | Value | Meaning |
| --- | --- | --- |
| `testDir` | `./tests` | Where spec files live |
| `fullyParallel` | `true` | Test files run in parallel |
| `retries` | `2` on CI, `0` locally | Retry flaky failures only in CI |
| `workers` | `1` on CI | Serial execution on CI |
| `reporter` | `html` | Generates an HTML report |
| `use.trace` | `on-first-retry` | Trace captured when a test is retried |
| `use.headless` | `false` | Browser window visible while running locally |

Three browser projects are configured: `chromium`, `firefox`, and `webkit`.

---

## Running Tests

Run all tests on all configured browsers:

```bash
npx playwright test
```

Run a single file:

```bash
npx playwright test tests/example.spec.ts
```

Run a single browser project:

```bash
npx playwright test --project=chromium
```

Run tests matching a keyword:

```bash
npx playwright test -g "login"
```

Run in headed (visible browser) mode:

```bash
npx playwright test --headed
```

Run in UI mode (watch, time-travel, pick locators):

```bash
npx playwright test --ui
```

Run with debugger stepping:

```bash
npx playwright test --debug
```

### Reports

Open the last HTML report:

```bash
npx playwright show-report
```

Show a trace file from a failed test:

```bash
npx playwright show-trace test-results/<test-folder>/trace.zip
```

---

## Playwright Codegen (Record & Generate)

Codegen records your browser actions and generates Playwright test code automatically.

### Start recording

```bash
npx playwright codegen
```

This opens a browser plus the Playwright Inspector. Interact with the page and the generated TypeScript appears live in the Inspector.

### Record against a specific URL

```bash
npx playwright codegen https://app.thetestingacademy.com/
```

### Save generated code directly to a file

```bash
npx playwright codegen --target playwright-test https://demo.playwright.dev/todomvc -o tests/todo.spec.ts
```

### Choose the browser

```bash
npx playwright codegen --browser firefox
npx playwright codegen --browser webkit
```

### Emulate a device

```bash
npx playwright codegen --device "iPhone 13"
```

List all available devices:

```bash
npx playwright codegen --list-devices
```

### Reuse authenticated state

1. Record a login session and save storage state:

```bash
npx playwright codegen --save-storage=auth.json https://app.thetestingacademy.com/
```

2. Reuse it in later recordings (skips the login step):

```bash
npx playwright codegen --load-storage=auth.json https://app.thetestingacademy.com/
```

### Codegen tips

- Toggle between **Record**, **Assert visibility**, **Assert text**, and **Assert value** in the Inspector toolbar.
- Use the **Pick locator** button to copy a resilient locator for any element.
- Prefer role-based locators (`getByRole`, `getByLabel`, `getByTestId`) over CSS/XPath — generated code favors these and they survive UI refactors better.
- Generated code is a starting point: refactor into page objects and remove hard-coded waits like `waitForTimeout`.

---

## Troubleshooting

**Browser executable missing**
```
browserType.launch: Executable doesn't exist at ...
```
Run `npx playwright install`.

**Linux system libraries missing**
Run `npx playwright install --with-deps`.

**Port or proxy issues**
Check `HTTPS_PROXY` / `HTTP_PROXY` environment variables.

---

## Useful Links

- [Playwright Documentation](https://playwright.dev/docs/intro)
- [Codegen Guide](https://playwright.dev/docs/codegen)
- [Test Configuration](https://playwright.dev/docs/test-configuration)
- [Locators](https://playwright.dev/docs/locators)
- [Trace Viewer](https://playwright.dev/docs/trace-viewer)

---

## Author

**Nikita Kamthe**
