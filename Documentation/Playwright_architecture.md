# Playwright Architecture — In-Depth Guide with Diagrams and Selenium Comparison

A complete walkthrough of how Playwright works internally, how a test flows from a
`.spec.ts` file down to real browser input dispatch, and how that architecture differs from
Selenium WebDriver.

- **Project:** Learning Playwright Fundamentals
- **Playwright Test:** 1.65.2
- **Language:** TypeScript
- **Browsers:** Chromium, Firefox, WebKit
- **Author:** Nikita Kamthe

---

## Table of Contents

1. [Mental Model in One Paragraph](#1-mental-model-in-one-paragraph)
2. [The Three Planes of Playwright](#2-the-three-planes-of-playwright)
3. [High-Level Architecture Diagram](#3-high-level-architecture-diagram)
4. [Layer-by-Layer Explanation](#4-layer-by-layer-explanation)
5. [The Protocol Layer](#5-the-protocol-layer)
6. [Browser-Specific Automation Channels](#6-browser-specific-automation-channels)
7. [The Injected Script (Selector Engine + Actionability)](#7-the-injected-script-selector-engine--actionability)
8. [Execution Flow: What Happens on `click()`](#8-execution-flow-what-happens-on-click)
9. [Auto-Waiting and Actionability Pipeline](#9-auto-waiting-and-actionability-pipeline)
10. [Isolation Model: Browser vs Context vs Page](#10-isolation-model-browser-vs-context-vs-page)
11. [Test Runner Architecture: Workers, Fixtures, Projects](#11-test-runner-architecture-workers-fixtures-projects)
12. [Tracing and Debuggability Internals](#12-tracing-and-debuggability-internals)
13. [Selenium Architecture](#13-selenium-architecture)
14. [Selenium Execution Flow](#14-selenium-execution-flow)
15. [Side-by-Side Architecture Comparison](#15-side-by-side-architecture-comparison)
16. [Detailed Comparison Table](#16-detailed-comparison-table)
17. [Why the Architectural Difference Produces Different Behavior](#17-why-the-architectural-difference-produces-different-behavior)
18. [Choosing Between Them](#18-choosing-between-them)
19. [How This Repository Maps to the Architecture](#19-how-this-repository-maps-to-the-architecture)
20. [Glossary](#20-glossary)

---

## 1. Mental Model in One Paragraph

Playwright is a **client-server automation framework where the client is your test process and
the server is a browser process controlled over a persistent, bidirectional connection**.
Instead of sending one HTTP command per browser operation, Playwright opens a single long-lived
WebSocket (or named pipe) to a "browser server", then executes actions through **JavaScript
injected into every frame** of the page. The test runner (`@playwright/test`) is a separate,
parallel-aware layer on top that spawns worker processes, gives each worker fixtures and an
isolated browser context, and records traces. Selenium, by contrast, is a **stateless HTTP RPC
architecture**: a client library issues a W3C WebDriver HTTP request per command, and a separate
native driver executable (chromedriver, geckodriver, ...) translates that request into
browser-native automation calls. Playwright pushes intelligence *into* the page; Selenium keeps
translation *outside* the page.

---

## 2. The Three Planes of Playwright

Every Playwright operation crosses three conceptual planes. Keeping these separate makes the
rest of the architecture easy to reason about.

| Plane | Runs where | Responsibility |
| --- | --- | --- |
| **Test plane** | Node.js test worker process | Spec files, fixtures, assertions (`expect`), retries, reporters, sharding |
| **Driver plane** | Node.js process (library or worker) | Public API (`page`, `locator`, `context`), protocol client, connection management, lifecycle |
| **Browser plane** | Browser process + renderer/frame JavaScript | Browser server dispatchers, injected script, selector engine, actionability checks, CDP / Juggler / WebKit bridge |

```
+-------------------------------------------------------------+
| TEST PLANE      (Node.js worker process)                    |
|   test(), describe(), fixtures, expect(), projects          |
+-------------------------------------------------------------+
                            |
                            v
+-------------------------------------------------------------+
| DRIVER PLANE    (Node.js client library)                    |
|   BrowserType -> Browser -> BrowserContext -> Page -> Locator|
|   Connection (WebSocket / pipe) -> protocol serialization   |
+-------------------------------------------------------------+
                            |
             WebSocket / pipe (persistent, bidirectional)
                            |
                            v
+-------------------------------------------------------------+
| BROWSER PLANE   (browser process)                           |
|   Browser server dispatchers -> Frame -> injected script    |
|   Chromium: CDP | Firefox: Juggler | WebKit: WebKit protocol|
+-------------------------------------------------------------+
                            |
                            v
                     Real browser engine
```

The critical boundary is the middle line. It is **one connection for the whole session**, not one
connection per command. That single design decision is the root cause of most behavioral
differences between Playwright and Selenium.

---

## 3. High-Level Architecture Diagram

```mermaid
graph TB
    subgraph TEST["Test Plane - Node.js Worker Process"]
        SPEC["Spec files<br/>tests/*.spec.ts"]
        RUNNER["@playwright/test runner<br/>scheduling, retries, projects"]
        FIX["Fixture system<br/>page, context, browser, request"]
        EXPECT["expect()<br/>web-first assertions"]
    end

    subgraph DRIVER["Driver Plane - Node.js Client"]
        API["Public API<br/>BrowserType / Browser / BrowserContext / Page / Locator"]
        CONN["Connection<br/>WebSocket or pipe"]
        DISPATCH["Dispatcher stubs<br/>serialize calls to protocol messages"]
    end

    subgraph SERVER["Browser Plane - Playwright Browser Server"]
        BS["BrowserServer dispatchers"]
        BCTX["BrowserContext dispatchers"]
        FRAME["Frame dispatchers"]
        INJ["Injected script per frame<br/>selector engine + actionability"]
    end

    subgraph ENGINE["Browser Engine"]
        BLINK["Blink / Chromium"]
        GECKO["Gecko / Firefox"]
        WEBKIT["WebKit"]
    end

    subgraph CHANNEL["Automation Channels"]
        CDP["Chrome DevTools Protocol"]
        JUGGLER["Juggler - patched Firefox"]
        WK["WebKit automation protocol"]
    end

    SPEC --> RUNNER
    RUNNER --> FIX
    FIX --> API
    EXPECT --> API
    API --> DISPATCH
    DISPATCH --> CONN
    CONN -->|"JSON messages over WebSocket"| BS
    BS --> BCTX --> FRAME --> INJ
    INJ --> CHANNEL
    CHANNEL --> BLINK
    CHANNEL --> GECKO
    CHANNEL --> WEBKIT
```

### Reading the diagram node by node

- **Spec files** — pure TypeScript. They contain no protocol details. They call `page` and
  `expect`, both of which arrive through fixtures.
- **Runner** — owns the *outer loop*: discovers spec files, splits them across workers, applies
  retries, honours `--project=chromium`, and emits results to reporters.
- **Fixture system** — dependency-injected objects per test. `browser` is shared, `context` is
  per-test by default, `page` is per-test. Fixtures are lazily created and torn down in reverse
  order.
- **expect()** — Playwright's web-first assertions do **not** snapshot the DOM once. They re-query
  and retry until the assertion passes or the timeout expires, driven from the Node.js side but
  evaluated in the page.
- **Public API** — an object graph that mirrors browser structure: `BrowserType` spawns
  `Browser`, `Browser` creates `BrowserContext`, `BrowserContext` creates `Page`, `Page` owns
  `Frame`s and `Locator`s. Every object is a thin proxy over a server-side dispatcher of the same
  name.
- **Connection** — the transport. Serializes method calls into protocol messages and correlates
  responses by ID. Supports WebSocket, named pipes (Windows), and stdio pipes.
- **Browser server dispatchers** — inside the browser process, Playwright runs its own
  JavaScript "server" code. Each `Browser`, `BrowserContext`, `Page`, `Frame` exists there too.
  This is the counterpart of the Node.js objects.
- **Injected script** — JavaScript injected into each frame. This is where selector resolution,
  hit-testing, and actionability live. **No external driver process is involved.**
- **Automation channels** — the browser-specific plumbing: CDP for Chromium, Juggler for Firefox,
  and the WebKit automation protocol for WebKit.

---

## 4. Layer-by-Layer Explanation

### 4.1 Test Runner layer (`@playwright/test`)

The runner is **not** required to use Playwright — you can use `playwright` (library) directly
with Mocha or plain Node. But in this project, `@playwright/test` adds:

- **Test discovery** by `testDir` (`./tests` here).
- **Worker process pool** — each worker is a real OS subprocess, so a crash or memory leak in one
  worker cannot take down the run.
- **Projects** — this repo defines `chromium`, `firefox`, and `webkit`. A project is a named
  bundle of `use` options; the same test file runs once per project.
- **Retries** — configured as `2` on CI, `0` locally, applied per test.
- **Fixtures** — including the `request` fixture for API calls that bypass the browser entirely.
- **Reporters** — `html` here; others include `list`, `json`, `junit`, `blob`.
- **Trace capture** — wired through `use.trace`, set to `on-first-retry` in this repo.

### 4.2 Driver layer (client library)

The `playwright` package exposes the API and manages the connection. Two important properties:

1. **Everything is a remote object.** `page.click()` is not a local function call that pokes at a
   DOM. It is a message to the server dispatcher.
2. **Calls are async and awaitable.** Because the transport is a network/pipe channel, each API
   call returns a promise resolved when the server confirms completion.

### 4.3 Browser server layer

Playwright ships **browser builds it controls** (Chromium, Firefox with Juggler patches, WebKit
with automation patches). On launch, it starts the browser with a small bootstrap script that
opens the Playwright protocol endpoint. The browser process then runs dispatchers that own real
browser state: pages, frames, cookies, network, permissions.

This is why `npx playwright install` exists: the browsers are not stock vendor binaries but
Playwright-patched builds.

### 4.4 Engine layer

Below the protocol is the actual rendering engine. Playwright never simulates a browser; it drives
the real one. Clicking dispatches real input events, which is why focus, `:hover`, event bubbling,
and CSS `:active` behave exactly as a user would experience them.

---

## 5. The Protocol Layer

Playwright defines **its own protocol**, not W3C WebDriver. Messages are structured JSON objects
with a `guid` (object identity), `method`, and `params`, plus a matching response.

Simplified message shape:

```jsonc
// Client -> Server
{
  "id": 42,
  "guid": "frame@c1e2...",
  "method": "click",
  "params": { "selector": "internal:role=button[name=\"Sign in\"]", "button": "left" },
  "metadata": { "wallTime": 1765000000000, "apiName": "locator.click" }
}

// Server -> Client
{ "id": 42, "result": { "value": null } }
{ "id": 42, "error": { "message": "...", "name": "TimeoutError" } }
```

Key architectural consequences:

| Property | Effect |
| --- | --- |
| **Persistent bidirectional channel** | Server can push events (console, network, dialogs, downloads, crashes) without polling |
| **Object identity via `guid`** | Client objects and server objects stay in sync; no re-resolution cost per call |
| **One round trip per high-level action** | `locator.click()` is one message; the polling loop runs inside the browser |
| **Metadata on every call** | Enables precise tracing, `apiName` attribution, and step timing |
| **Errors are structured** | Timeout vs strict-mode violation vs navigation errors are distinguishable |

---

## 6. Browser-Specific Automation Channels

Playwright presents one API but speaks three low-level dialects.

```mermaid
graph LR
    API["Playwright API<br/>one unified surface"]
    API --> CDP["Chromium<br/>Chrome DevTools Protocol"]
    API --> JUG["Firefox<br/>Juggler (Playwright-patched)"]
    API --> WKT["WebKit<br/>WebKit automation protocol"]

    CDP --> CDPD["DOM, Input, Network, Page,<br/>Runtime domains"]
    JUG --> JUGD["Page, Runtime, Network,<br/>Input domains"]
    WKT --> WKTD["Page, Runtime, Network,<br/>Input proxies"]
```

### Chromium — CDP

Chromium already exposes CDP for DevTools. Playwright uses it for input dispatch, network
interception (`Fetch`/`Network` domains), DOM access, and page lifecycle. Playwright also uses
`Runtime.evaluate` to install the injected script.

### Firefox — Juggler

Firefox has no CDP. Playwright maintains a patch set adding **Juggler**, a protocol inspired by
CDP but native to Gecko. Firefox support therefore requires Playwright's patched Firefox build.

### WebKit — WebKit automation protocol

WebKit (Safari's engine) is patched with an automation protocol that exposes page, network, and
input capabilities. This is why Playwright can test "Safari" behavior without running macOS
Safari: it runs a patched WebKit build on Linux/Windows/macOS.

### Why a unified API over three protocols matters

A single `page.route()` call must behave identically on all three engines even though the
underlying interception mechanism differs. Playwright absorbs those differences in the browser
plane, so tests remain engine-agnostic — which is exactly what this repo relies on when it runs
the same specs across `chromium`, `firefox`, and `webkit` projects.

---

## 7. The Injected Script (Selector Engine + Actionability)

The injected script is the most under-appreciated part of the architecture. It is JavaScript
that Playwright installs into **every frame** (main frame and each iframe) and re-installs after
navigation.

```mermaid
graph TB
    subgraph FRAME["Each Frame"]
        INJ["Injected script"]
        SEL["Selector engine<br/>role, text, label, testid, CSS, XPath"]
        ACT["Actionability engine<br/>visible, stable, enabled, receives events"]
        HIT["Hit testing<br/>elementFromPoint / shadow-aware"]
        EVT["Event synthesis<br/>trusted input dispatch"]
    end

    PROTO["Playwright protocol"] --> INJ
    INJ --> SEL
    SEL --> ACT
    ACT --> HIT
    ACT --> EVT
    HIT --> DOM["Live DOM"]
    EVT --> DOM
```

### Selector engine

Locators such as `getByRole('button', { name: 'Sign in' })` compile to Playwright's own selector
syntax (for example `internal:role=button[name="Sign in"]`). The engine resolves them **inside the
page**, against the live DOM, including open shadow roots and frame chains. Because resolution
happens in-page, there is no need to ship a DOM snapshot to the driver per attempt.

### Actionability engine

Before performing an action, the injected script checks the element against a pipeline:

1. **Attached** — element exists in the DOM.
2. **Visible** — non-empty bounding box, `visibility` not `hidden`.
3. **Stable** — bounding box unchanged across at least two animation frames (not moving).
4. **Receives events** — hit test at the action point returns this element (not an overlay).
5. **Enabled** — not `disabled`; for inputs, **editable**.

If any check fails, the script waits and re-checks, inside the browser, respecting the action
timeout. This is **auto-waiting**. No `sleep`, no `WebDriverWait`, no `ExpectedConditions`.

---

## 8. Execution Flow: What Happens on `click()`

```mermaid
sequenceDiagram
    autonumber
    participant Test as Test code (tests/*.spec.ts)
    participant Fix as Fixtures / Runner
    participant Client as Node.js Client (page/locator)
    participant Server as Browser Server dispatcher
    participant Inj as Injected script (frame)
    participant Engine as Browser engine

    Test->>Fix: await page.getByRole('button', { name: 'Sign in' }).click()
    Fix->>Client: locator created (lazy, no query yet)
    Client->>Server: protocol message: frame.click(selector, params)

    loop Until actionability passes or timeout
        Server->>Inj: resolve selector in live DOM
        Inj->>Engine: query DOM, get bounding box
        Engine-->>Inj: element + box
        Inj->>Inj: attached / visible / stable / receives events / enabled
        Note over Inj,Engine: If a check fails, wait and retry in-page
    end

    Inj->>Engine: dispatch real input events (CDP / Juggler / WebKit)
    Engine-->>Inj: DOM updates, possible navigation
    Inj-->>Server: action complete, new page state
    Server-->>Client: response
    Client-->>Test: promise resolves
```

### Step-by-step explanation

1. **Locator creation is lazy.** `getByRole(...)` records a selector; it does not touch the
   browser. Nothing is resolved until an action or assertion is awaited.
2. **One protocol message.** The click becomes a single `frame.click` message with the selector
   and options — not "find element" followed by "click element".
3. **Resolution and waiting happen in the page.** The loop is inside the injected script, so it
   is fast (no IPC per retry) and aware of layout.
4. **Input is synthesized at the engine level.** Trusted events are dispatched, so the page
   behaves as if a user clicked.
5. **Navigation is detected as part of the same action.** Playwright waits for any navigation it
   caused to settle before resolving, avoiding the classic Selenium
   `StaleElementReferenceException` dance.

Contrast: Selenium would send `POST /session/{id}/element` (find), receive an element ID, then
`POST /session/{id}/element/{eid}/click`. Two HTTP round trips, and if the DOM changed in between,
the element ID is stale and the click fails.

---

## 9. Auto-Waiting and Actionability Pipeline

```mermaid
flowchart TD
    A["Locator action requested"] --> B{"Resolves to how many elements?"}
    B -->|"0 elements"| W1["Wait and retry<br/>until timeout"]
    B -->|"more than 1"| S["Strict mode error<br/>(unless .first() / .nth())"]
    B -->|"exactly 1"| C{"Attached?"}
    C -->|"no"| W1
    C -->|"yes"| D{"Visible?"}
    D -->|"no"| W1
    D -->|"yes"| E{"Stable?<br/>box unchanged 2 frames"}
    E -->|"no"| W1
    E -->|"yes"| F{"Receives events?<br/>hit test passes"}
    F -->|"no"| W1
    F -->|"yes"| G{"Enabled / editable?"}
    G -->|"no"| W1
    G -->|"yes"| H["Perform action<br/>dispatch trusted input"]
    H --> I["Wait for resulting navigation /<br/>network idle as configured"]
    I --> J["Resolve promise"]
    W1 --> B
```

Two properties fall out of this diagram:

- **Determinism over speed.** The same locator that fails today because an overlay was present
  will pass a second later when the overlay disappears — no code change required.
- **Strictness.** Ambiguous locators fail loudly instead of silently acting on the first match,
  which is a common source of flaky Selenium suites.

Web-first assertions follow the same retry philosophy:

```mermaid
flowchart LR
    AS["await expect(locator).toHaveText('Dashboard')"] --> G1["Read current text in page"]
    G1 --> Q{"Matches?"}
    Q -->|"yes"| P["Pass"]
    Q -->|"no"| T{"Timeout?"}
    T -->|"no"| WAIT["Wait briefly, re-read"]
    WAIT --> G1
    T -->|"yes"| F["Fail with last observed value"]
```

---

## 10. Isolation Model: Browser vs Context vs Page

Playwright's object graph gives you a cheap isolation primitive that Selenium lacks natively.

```mermaid
graph TB
    BT["BrowserType<br/>chromium / firefox / webkit"]
    BT -->|"launch()"| B1["Browser process (Chromium)"]
    BT -->|"launch()"| B2["Browser process (Firefox)"]

    B1 --> C1["BrowserContext 1<br/>cookies, storage, cache isolated"]
    B1 --> C2["BrowserContext 2<br/>cookies, storage, cache isolated"]
    B1 --> C3["BrowserContext 3<br/>mobile emulation"]

    C1 --> P1["Page"]
    C1 --> P2["Page"]
    C2 --> P3["Page"]
    C3 --> P4["Page"]

    P1 --> F1["Frame (main)"]
    F1 --> F2["Frame (iframe)"]
```

### Why contexts matter architecturally

- A **BrowserContext** is an isolated, incognito-like profile inside one browser process. Creating
  one costs milliseconds — no new process tree.
- Tests that each get their own context are isolated by storage, cookies, cache, and permissions,
  **without** launching a browser per test.
- This is how Playwright achieves parallel isolation cheaply: one browser process can host many
  contexts, and each worker owns its own browser.

In Selenium, an equivalent fresh profile normally means a new driver session and often a new
browser process, which is the dominant cost in large suites.

---

## 11. Test Runner Architecture: Workers, Fixtures, Projects

```mermaid
graph TB
    CLI["npx playwright test"] --> MAIN["Main process<br/>loads config, discovers specs"]
    MAIN --> SCHED["Scheduler<br/>splits by file/project"]
    SCHED --> W1["Worker process 1<br/>chromium project"]
    SCHED --> W2["Worker process 2<br/>firefox project"]
    SCHED --> W3["Worker process 3<br/>webkit project"]

    W1 --> FB1["Browser (chromium)"]
    W2 --> FB2["Browser (firefox)"]
    W3 --> FB3["Browser (webkit)"]

    FB1 --> CTX1["Context per test"]
    FB2 --> CTX2["Context per test"]
    FB3 --> CTX3["Context per test"]

    W1 --> REP["Result stream"]
    W2 --> REP
    W3 --> REP
    REP --> HTML["HTML reporter<br/>playwright-report/"]
    REP --> TRACE["Trace artifacts<br/>test-results/"]
```

### Worker lifecycle

- Each worker receives **whole test files** (not individual tests) to keep fixture setup efficient.
- The `browser` fixture is created once per worker; `context` and `page` are per test.
- `fullyParallel: true` in this repo allows tests inside a file to run in different workers when
  possible; `workers` is capped to `1` on CI to stabilize resource usage.

### Projects as a configuration matrix

```mermaid
graph LR
    T["tests/example.spec.ts"] --> PC["Project: chromium"]
    T --> PF["Project: firefox"]
    T --> PW["Project: webkit"]
    PC --> R1["Result: chromium"]
    PF --> R2["Result: firefox"]
    PW --> R3["Result: webkit"]
```

A project is a **cross-product axis**, not a separate suite. Adding `--project=chromium` narrows
the matrix. This is a runner-level concept; Selenium has no equivalent inside the client library —
you would script the matrix yourself or lean on pytest parametrization / TestNG suites.

### Sharding and distribution

`--shard=1/3` splits tests across machines deterministically by file hash. Selenium's analogous
capability lives in **Selenium Grid** (a separate infrastructure component), not in the client
library.

---

## 12. Tracing and Debuggability Internals

Tracing is an architectural feature, not a bolt-on.

```mermaid
graph LR
    ACT["Every protocol action<br/>with metadata: wallTime, apiName"] --> TR["Trace recorder"]
    NET["Network events"] --> TR
    DOM["DOM snapshots + screencast frames"] --> TR
    LOG["Console logs, errors"] --> TR
    TR --> ZIP["trace.zip"]
    ZIP --> VIEW["npx playwright show-trace<br/>or Trace Viewer UI"]
```

Because every action already carries a name and timestamp, the trace can reconstruct a
**time-ordered, inspectable timeline**: before/after DOM snapshots, network waterfall, console,
and source mapping back to the exact `await` line. The trace is recorded inside the browser plane
and streamed over the same persistent connection.

Selenium relies on the driver's logging (`goog:loggingPrefs`, browser logs) and external tools
such as your test framework's reports, plus video capture via third-party plugins. The equivalent
of time-travel DOM inspection requires additional tooling.

---

## 13. Selenium Architecture

Selenium is built around the **W3C WebDriver** specification: a stateless HTTP RPC contract
between a client library and a browser driver.

```mermaid
graph TB
    subgraph TEST["Test Code"]
        JAVA["Java / Python / JS / C# / Ruby"]
    end

    subgraph CLIENT["Client Library"]
        BIND["Language bindings<br/>RemoteWebDriver"]
        HTTPC["HTTP client"]
    end

    subgraph GRID["Optional: Selenium Grid"]
        HUB["Hub / Router"]
        N1["Node 1"]
        N2["Node 2"]
    end

    subgraph DRIVERS["Browser Drivers (native executables)"]
        CD["chromedriver"]
        GD["geckodriver"]
        ED["msedgedriver"]
        SD["SafariDriver"]
    end

    subgraph BROWSERS["Browsers"]
        CH["Chrome"]
        FF["Firefox"]
        ME["Edge"]
        SF["Safari"]
    end

    JAVA --> BIND --> HTTPC
    HTTPC -->|"HTTP JSON, W3C WebDriver"| CD
    HTTPC -.->|"via Grid"| HUB
    HUB --> N1
    HUB --> N2
    N1 --> CD
    N2 --> GD

    CD -->|"native automation / CDP"| CH
    GD -->|"Marionette"| FF
    ED -->|"native automation / CDP"| ME
    SD -->|"Apple automation"| SF
```

### The essential parts

1. **Client bindings** — translate language-level calls into HTTP requests. `driver.click()` is
   literally an HTTP POST.
2. **Browser driver** — a **separate native executable** that must match the browser version.
   It listens on a local port, accepts WebDriver commands, and drives the browser.
3. **W3C WebDriver protocol** — a stateless request/response contract. Each command is an
   independent HTTP call with a session ID.
4. **Selenium Grid** — optional hub/node topology for distributing sessions across machines.
5. **BiDi (WebDriver BiDi)** — a newer, optional WebSocket-based protocol that complements
   WebDriver. It improves eventing, but the classic command model remains HTTP-centric.

### What this implies

- **One HTTP round trip per command.** `findElement` + `click` = two POSTs.
- **Element references are session-scoped IDs.** If the DOM changes, the ID goes stale and the
  next command fails.
- **Waiting is the test's responsibility.** Explicit waits (`WebDriverWait`, `ExpectedConditions`)
  or implicit waits. There is no built-in actionability pipeline.
- **Driver version alignment** is an operational concern (`chromedriver` vs Chrome version).
- **The driver is a separate process** in the chain: test -> driver -> browser.

---

## 14. Selenium Execution Flow

```mermaid
sequenceDiagram
    autonumber
    participant Test as Test code
    participant Lib as Selenium client
    participant Drv as Browser driver (chromedriver)
    participant Br as Browser

    Test->>Lib: driver.get("https://app...")
    Lib->>Drv: POST /session/{id}/url
    Drv->>Br: navigate
    Br-->>Drv: page loading
    Drv-->>Lib: {value: null}
    Lib-->>Test: returns

    Test->>Lib: driver.findElement(By.id("signin"))
    Lib->>Drv: POST /session/{id}/element
    Drv->>Br: locate node
    Br-->>Drv: node reference
    Drv-->>Lib: {element-6066-11e4-a52e-4f735466cecf: "abc"}
    Lib-->>Test: WebElement

    Test->>Lib: element.click()
    Lib->>Drv: POST /session/{id}/element/abc/click
    Drv->>Br: native click dispatch
    Br-->>Drv: ok / stale element
    Drv-->>Lib: {value: null} or error
    Lib-->>Test: returns or throws
```

### Failure modes visible in this flow

- **Stale element.** The reference `abc` is invalid after a re-render; the click POST fails.
- **Not interactable.** The element exists but is covered; the driver rejects the click, and the
  test must add an explicit wait for the overlay to disappear.
- **No built-in retry.** Timeouts are opt-in.

These are not bugs — they are the direct consequence of a stateless, per-command RPC design
combined with an external driver.

---

## 15. Side-by-Side Architecture Comparison

```mermaid
graph TB
    subgraph PW["Playwright"]
        direction TB
        P1["Test process"] --> P2["Node.js client"]
        P2 -->|"persistent WebSocket / pipe"| P3["Browser server in browser process"]
        P3 --> P4["Injected script per frame"]
        P4 --> P5["Browser engine"]
        style P2 fill:#dff,stroke:#088
        style P3 fill:#dff,stroke:#088
    end

    subgraph SL["Selenium"]
        direction TB
        S1["Test process"] --> S2["Client library"]
        S2 -->|"HTTP per command"| S3["Driver executable<br/>(separate process)"]
        S3 -->|"native / CDP"| S4["Browser engine"]
        style S3 fill:#fdd,stroke:#a00
    end
```

### The one-line distinction

**Playwright: 2 hops, one persistent channel, logic inside the page.
Selenium: 3+ hops, one HTTP request per command, logic inside a driver executable.**

```mermaid
graph LR
    subgraph H["Hop counts"]
        H1["Playwright click<br/>test -> browser server -> injected -> engine"]
        H2["Selenium click<br/>test -> client -> driver -> engine<br/>(find is a separate trip)"]
    end
```

### Architectural axis comparison

| Axis | Playwright | Selenium |
| --- | --- | --- |
| Transport | Persistent WebSocket / pipe | Stateless HTTP per command |
| Protocol | Playwright protocol (JSON over WS) | W3C WebDriver (+ optional BiDi) |
| Driver process | None separate; browser server runs in-process | Separate native executable per browser |
| Browser builds | Playwright-patched (incl. WebKit) | Vendor browsers, version-matched drivers |
| Page intelligence | Injected script (selector + actionability) | In driver, via native automation calls |
| Waiting | Built-in auto-wait + web-first assertions | Explicit / implicit waits by the test |
| Isolation | BrowserContext (cheap, incognito-like) | New session/profile per test (heavier) |
| Parallelism | Built into runner (workers, projects, shards) | Via framework + Grid |
| Events | Pushed over the persistent channel | Polling / driver logs; BiDi improves this |
| Debug artifacts | Trace Viewer with DOM snapshots | Logs, third-party video/screenshot tooling |
| Mobile | Device emulation + native mobile via separate drivers | Appium ecosystem |
| Language support | TS/JS, Python, Java, .NET | Java, Python, JS, C#, Ruby, PHP, Kotlin |

---

## 16. Detailed Comparison Table

| Dimension | Playwright | Selenium WebDriver |
| --- | --- | --- |
| **Architecture style** | Client + in-browser server, stateful session | Client + external driver, stateless RPC |
| **Communication** | Single WebSocket/pipe for the session | HTTP request/response per command |
| **Round trips per action** | 1 | 2+ (find, then act) |
| **Element model** | Locators resolved lazily at action time | Element IDs resolved eagerly at find time |
| **Stale element risk** | Effectively eliminated (re-resolved each action) | Present by design after DOM changes |
| **Auto-waiting** | Yes, actionability checks in-page | No; explicit waits required |
| **Assertions** | `expect` with built-in retry (web-first) | Framework assertions (`assertEquals`, ...) without retry |
| **Selectors** | Role, text, label, placeholder, testid, CSS, XPath | ID, name, CSS, XPath, link text, class, tag |
| **Strictness** | Strict mode by default (ambiguous locator fails) | First match wins silently |
| **Browser coverage** | Chromium, Firefox, WebKit (patched builds) | Chrome, Firefox, Edge, Safari (vendor builds) |
| **Safari testing** | WebKit on any OS | Safari only on macOS |
| **Browser install** | `npx playwright install` | Driver + browser must be managed separately |
| **Version alignment pain** | Bundled, matched by Playwright version | Driver/browser mismatch is a common failure |
| **Isolation primitive** | BrowserContext | New session / profile |
| **Parallel execution** | Runner workers + projects + shards | Framework + Selenium Grid |
| **Distributed runs** | Sharding / remote browser servers | Selenium Grid, cloud providers |
| **Network interception** | `page.route()` across all engines | BiDi or CDP passthrough (engine-dependent) |
| **Auth state reuse** | `storageState` (cookies + localStorage) | Manual cookie/localStorage scripting |
| **File downloads/uploads** | First-class APIs and events | Workarounds and driver-specific capabilities |
| **Multi-tab / popup** | First-class `Page` from context events | `driver.getWindowHandles()` juggling |
| **iframes** | `frameLocator` with locator chaining | `switchTo().frame()`, risking context confusion |
| **Shadow DOM** | Built into locators | CSS/XPath limitations; JS workarounds |
| **Tracing** | Trace Viewer: DOM snapshots + network + console | Logs, screenshots, third-party video |
| **Test runner** | `@playwright/test` (with UI mode) | None bundled; JUnit/TestNG/pytest/NUnit |
| **Mobile native apps** | Not the core product | Appium (separate project) |
| **Legacy browser support** | Modern engines only | Widest ecosystem and oldest-browser reach |
| **Community/ecosystem age** | Newer (2019+), fast-growing | Mature (2004+), largest ecosystem |
| **Grid/cloud vendors** | Growing support | Broadest vendor support |
| **Language bindings** | 4 official | 6+ official |

---

## 17. Why the Architectural Difference Produces Different Behavior

### 17.1 Flakiness

Selenium flakiness is frequently rooted in the **gap between commands**. Between `findElement`
and `click`, the DOM can change; the element ID becomes stale, or an overlay appears. Playwright
collapses find + wait + act into a single in-page operation, so the gap disappears. The browser
decides when the element is ready, instead of the test guessing with a sleep.

### 17.2 Speed

Two effects compound:

1. **Fewer round trips** — one action message instead of find + act.
2. **Cheaper isolation** — a new `BrowserContext` is far faster than a new driver session and
   browser launch.

There is a counterpoint: Playwright's auto-wait can make a *failing* test slower (it waits to the
timeout) and Playwright is not magically faster per raw command over a local pipe. The wins show
up at suite scale, where eliminated retries and cheap contexts dominate.

### 17.3 Debuggability

Because actions flow through one channel with metadata, Playwright can record a coherent trace.
Selenium's per-command HTTP model leaves correlation to external tooling, so reconstructing
"what did the page look like at the moment of failure" requires extra infrastructure.

### 17.4 Browser coverage trade-off

Playwright's patched builds buy consistency (same behavior across OSes, WebKit on Linux) at the
cost of **not** testing the exact vendor binary your users run. Selenium drives the real vendor
browser, which is closer to production but introduces driver-version coupling.

### 17.5 Ecosystem trade-off

Selenium's age and Grid/cloud integrations make it the safer choice in enterprises with existing
infrastructure, many languages, or Appium needs. Playwright's integrated runner trades ecosystem
breadth for a tighter, more coherent developer experience.

---

## 18. Choosing Between Them

| If your priority is... | Lean toward |
| --- | --- |
| Fast, low-flake modern web UI suites | Playwright |
| Cross-engine consistency including WebKit | Playwright |
| Trace-based root-cause analysis | Playwright |
| Existing Grid/cloud investment at scale | Selenium |
| Maximum language and vendor breadth | Selenium |
| Native mobile apps (Appium) | Selenium ecosystem |
| Testing the exact vendor browser binary | Selenium |
| API + UI testing in one runner | Playwright (`request` fixture) |
| Legacy/old browser coverage | Selenium |

In practice, many organizations run both: Playwright for new UI suites, Selenium for legacy
coverage and Appium.

---

## 19. How This Repository Maps to the Architecture

```
LearningPlaywrightFundamentals/
├── Documentation/
│   └── Playwright_architecture.md     <- this document
├── tests/
│   ├── example.spec.ts                <- Test plane, discovery target
│   └── tta.check.spec.ts              <- Test plane, real login flow
├── playwright.config.ts               <- Runner config: projects, retries, trace
├── package.json                       <- Driver plane dependency (@playwright/test)
├── playwright-report/                 <- Reporter output (HTML)
└── test-results/                      <- Trace / artifact output
```

Mapping each config option to the architecture:

| Config in this repo | Plane it affects | Architectural meaning |
| --- | --- | --- |
| `testDir: './tests'` | Test plane | Discovery root |
| `fullyParallel: true` | Test plane | Scheduler may split tests across workers |
| `retries: CI ? 2 : 0` | Test plane | Outer retry loop in the runner |
| `workers: CI ? 1 : undefined` | Test plane | Worker pool size (CPU-based locally) |
| `reporter: 'html'` | Test plane | Result consumer |
| `trace: 'on-first-retry'` | Browser plane -> Test plane | Trace recording triggered by retry |
| `headless: false` | Browser plane | Browser window visible for local debugging |
| `projects: chromium/firefox/webkit` | Driver -> Browser plane | One protocol dialect per project |

A single test therefore exercises three different protocol paths depending on `--project`, while
the test code itself never changes. That is the payoff of the unified API over three automation
channels.

---

## 20. Glossary

| Term | Meaning |
| --- | --- |
| **BrowserContext** | Isolated browser session (cookies, storage, cache) inside one browser process |
| **Browser server** | Playwright's JavaScript server running inside the browser process |
| **CDP** | Chrome DevTools Protocol, Chromium's automation/observability protocol |
| **Connection** | The persistent WebSocket/pipe between client and browser server |
| **Dispatcher** | Server-side object that receives protocol calls for a client object |
| **Fixture** | Dependency-injected, lifecycle-managed test resource (`page`, `browser`, `request`) |
| **Injected script** | JavaScript installed per frame providing selectors and actionability |
| **Juggler** | Playwright's patched Firefox automation protocol |
| **Locator** | Lazy selector handle resolved at action time, with auto-wait and strictness |
| **Project** | Named configuration bundle in the runner (e.g. `chromium`, `firefox`) |
| **Shard** | Deterministic slice of the test suite for distributed runs |
| **StorageState** | Serialized cookies + localStorage used to reuse authentication |
| **Strict mode** | Fails when a locator resolves to more than one element |
| **Trace** | Recorded timeline of actions, DOM snapshots, network, and console |
| **W3C WebDriver** | Stateless HTTP protocol used by Selenium |
| **WebDriver BiDi** | Newer WebSocket-based Selenium protocol, complementary to WebDriver |
| **Worker** | OS subprocess that executes test files in the runner |

---

## References

- Playwright documentation: <https://playwright.dev/docs/intro>
- Locators: <https://playwright.dev/docs/locators>
- Auto-waiting: <https://playwright.dev/docs/actionability>
- Trace Viewer: <https://playwright.dev/docs/trace-viewer>
- Test configuration: <https://playwright.dev/docs/test-configuration>
- W3C WebDriver: <https://www.w3.org/TR/webdriver2/>
- WebDriver BiDi: <https://w3c.github.io/webdriver-bidi/>
- Selenium Grid: <https://www.selenium.dev/documentation/grid/>
