# Building Your Own AI-Powered Browser Automation System

## Overview

This guide will help you understand and customize the Gemini Browser to create your own browser automation system that can be integrated with your automation AI assistant.

## System Architecture

### Core Components

1. **Frontend (Next.js + React)**
   - User interface for entering commands
   - Real-time visualization of browser actions
   - Server-Sent Events (SSE) for streaming updates

2. **Backend (Next.js API Routes)**
   - Session management (creates/destroys browser instances)
   - Agent streaming (executes AI-driven automation)
   - Browser control via Browserbase + Stagehand

3. **AI Agent (Gemini Computer Use)**
   - Powered by `gemini-2.5-computer-use-preview-10-2025`
   - Uses Stagehand framework for browser automation
   - Natural language understanding for web tasks

4. **Browser Infrastructure (Browserbase)**
   - Cloud-hosted browsers (no local Chrome needed)
   - Multi-region support (us-west-2, us-east-1, eu-central-1, ap-southeast-1)
   - Live debugging with visual feedback

---

## Key Files and Their Purposes

### 1. Session Management (`app/api/session/route.ts`)
**Purpose**: Creates and manages remote browser sessions

**Key Functions**:
- `createSession()` - Spawns a new browser instance
- `endSession()` - Releases browser resources
- `getDebugUrl()` - Gets live view URL for the browser

**Configuration Options**:
```typescript
{
  projectId: "your-browserbase-project-id",
  proxies: true,  // Enable proxy rotation
  browserSettings: {
    viewport: { width: 2560, height: 1440 },
    blockAds: true,
    advancedStealth: true,
    os: "windows"  // or "linux"
  },
  keepAlive: true,
  region: "us-west-2"  // Auto-selected based on user timezone
}
```

### 2. Agent Execution (`app/api/agent/stream/route.ts`)
**Purpose**: Runs the AI agent with streaming updates

**How It Works**:
```typescript
// 1. Initialize Stagehand with Browserbase session
const stagehand = new Stagehand({
  env: "BROWSERBASE",
  browserbaseSessionID: sessionId,
  modelName: "openai/gpt-4o",  // Used for DOM understanding
  useAPI: false,  // Direct browser control
  verbose: 2
});

// 2. Create Gemini agent
const agent = stagehand.agent({
  provider: "google",
  model: "gemini-2.5-computer-use-preview-10-2025",
  options: { apiKey: process.env.GOOGLE_API_KEY },
  instructions: AGENT_INSTRUCTIONS
});

// 3. Execute task with auto-screenshot
const result = await agent.execute({
  instruction: userGoal,
  autoScreenshot: true,
  waitBetweenActions: 200,
  maxSteps: 100
});
```

**Streaming Events**:
- `start` - Agent begins execution
- `log` - Reasoning, thoughts, and actions
- `step` - Individual action completed
- `done` - Task finished with results
- `error` - Something went wrong
- `metrics` - Performance statistics

### 3. Frontend Hook (`app/hooks/useAgentStream.ts`)
**Purpose**: Manages SSE connection and state

**State Management**:
```typescript
{
  sessionId: string | null,
  sessionUrl: string | null,  // Live browser view
  steps: BrowserStep[],        // Action history
  logs: LogEvent[],            // Raw events
  isLoading: boolean,
  isFinished: boolean,
  error: string | null,
  invokedTools: string[]       // Tools used
}
```

### 4. Agent Instructions (`constants/prompt.ts`)
**Purpose**: System prompt that defines agent behavior

**Key Rules**:
- Work in atomic steps (one action per step)
- Prefer direct navigation over search
- Avoid risky actions (downloads, logins)
- No keyboard shortcuts - always click then type
- Blocked sites list for safety

---

## How to Customize for Your Use Case

### Option 1: Simple Integration (Use as-is with API calls)

Create a wrapper script to programmatically control the browser:

```typescript
// your-automation-client.ts
class BrowserAutomation {
  private baseUrl = 'http://your-deployed-browser.com';

  async executeTask(instruction: string): Promise<any> {
    // 1. Create session
    const sessionRes = await fetch(`${this.baseUrl}/api/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ timezone: 'PST' })
    });
    const { sessionId, sessionUrl } = await sessionRes.json();

    // 2. Start agent with SSE
    const eventSource = new EventSource(
      `${this.baseUrl}/api/agent/stream?sessionId=${sessionId}&goal=${encodeURIComponent(instruction)}`
    );

    return new Promise((resolve, reject) => {
      const steps = [];

      eventSource.addEventListener('log', (e) => {
        const log = JSON.parse(e.data);
        console.log('Agent:', log.message);
      });

      eventSource.addEventListener('step', (e) => {
        const step = JSON.parse(e.data);
        steps.push(step);
      });

      eventSource.addEventListener('done', (e) => {
        const result = JSON.parse(e.data);
        eventSource.close();
        resolve({ result, steps, sessionUrl });
      });

      eventSource.addEventListener('error', (e) => {
        eventSource.close();
        reject(new Error('Agent failed'));
      });
    });
  }
}

// Usage
const browser = new BrowserAutomation();
const result = await browser.executeTask('Find the price of NVIDIA stock');
console.log(result);
```

### Option 2: Custom AI Model Integration

Replace Gemini with your own AI assistant:

```typescript
// app/api/agent/stream/route.ts (modified)

// Instead of Gemini agent:
const agent = stagehand.agent({
  provider: "google",
  model: "gemini-2.5-computer-use-preview-10-2025",
  // ...
});

// Use your own AI:
import { YourAIAssistant } from '@/lib/your-ai';

const assistant = new YourAIAssistant({
  apiKey: process.env.YOUR_AI_API_KEY
});

// Custom execution loop
while (!taskComplete && stepCount < maxSteps) {
  // 1. Get current page state
  const screenshot = await page.screenshot();
  const html = await page.content();

  // 2. Ask your AI what to do next
  const decision = await assistant.decide({
    goal: instruction,
    currentState: { screenshot, html },
    history: previousSteps
  });

  // 3. Execute the action
  if (decision.action === 'navigate') {
    await page.goto(decision.url);
  } else if (decision.action === 'click') {
    await page.click(decision.selector);
  } else if (decision.action === 'type') {
    await page.type(decision.selector, decision.text);
  }

  // 4. Stream update to frontend
  send('step', { action: decision, result: 'success' });

  stepCount++;
}
```

### Option 3: Headless Mode (No UI)

Create a command-line or API-only version:

```typescript
// cli-browser.ts
import { Stagehand } from "@browserbasehq/stagehand";
import Browserbase from "@browserbasehq/sdk";

async function runTask(instruction: string) {
  // Create session
  const bb = new Browserbase({ apiKey: process.env.BROWSERBASE_API_KEY });
  const session = await bb.sessions.create({
    projectId: process.env.BROWSERBASE_PROJECT_ID,
    browserSettings: { viewport: { width: 1920, height: 1080 } }
  });

  // Initialize Stagehand
  const stagehand = new Stagehand({
    env: "BROWSERBASE",
    browserbaseSessionID: session.id,
    modelName: "openai/gpt-4o"
  });

  await stagehand.init();

  // Execute with your AI
  const result = await yourAIExecute(stagehand.page, instruction);

  // Cleanup
  await stagehand.close();
  await bb.sessions.update(session.id, { status: "REQUEST_RELEASE" });

  return result;
}

// Usage
const result = await runTask('Find latest crypto prices');
console.log(result);
```

---

## Integration with Your Automation AI Assistant

### Approach 1: Browser as a Tool/Function

Expose browser automation as a function your AI can call:

```typescript
// tools/browser-tool.ts
export const browserTool = {
  name: 'web_browser',
  description: 'Control a real web browser to navigate sites, extract data, and interact with pages',
  parameters: {
    type: 'object',
    properties: {
      instruction: {
        type: 'string',
        description: 'Natural language instruction for what to do in the browser'
      },
      timeout: {
        type: 'number',
        description: 'Maximum seconds to wait',
        default: 300
      }
    },
    required: ['instruction']
  },
  execute: async (params) => {
    const automation = new BrowserAutomation();
    return await automation.executeTask(params.instruction);
  }
};

// In your AI assistant:
const tools = [browserTool, otherTools];
const response = await aiAssistant.chat({
  message: 'What is the current NVIDIA stock price?',
  tools
});
// AI will call browserTool automatically if needed
```

### Approach 2: Direct Stagehand Integration

Embed Stagehand directly in your AI assistant:

```typescript
// your-ai-assistant.ts
import { Stagehand } from "@browserbasehq/stagehand";

class AIAssistant {
  private stagehand: Stagehand | null = null;

  async enableBrowser() {
    this.stagehand = new Stagehand({
      env: "BROWSERBASE",
      modelName: "openai/gpt-4o",
      browserbaseSessionCreateParams: {
        projectId: process.env.BROWSERBASE_PROJECT_ID
      }
    });
    await this.stagehand.init();
  }

  async processCommand(userInput: string) {
    // Your AI decides if browser is needed
    const needsBrowser = await this.analyze(userInput);

    if (needsBrowser) {
      if (!this.stagehand) await this.enableBrowser();

      // Use Stagehand's page for automation
      await this.stagehand.page.goto('https://example.com');
      const data = await this.stagehand.extract({
        instruction: 'Get all product prices',
        schema: { prices: 'array of numbers' }
      });

      return this.formatResponse(data);
    } else {
      return this.regularResponse(userInput);
    }
  }
}
```

### Approach 3: Multi-Agent System

Browser agent as one of many specialist agents:

```typescript
// agents/browser-agent.ts
export class BrowserAgent {
  private stagehand: Stagehand;

  async handleTask(task: Task): Promise<Result> {
    // Specialized browser operations
    switch (task.type) {
      case 'scrape':
        return await this.scrapeData(task.url, task.selectors);
      case 'interact':
        return await this.interactWithPage(task.instructions);
      case 'monitor':
        return await this.monitorChanges(task.url, task.interval);
    }
  }
}

// Main AI coordinator
class AICoordinator {
  private agents = {
    browser: new BrowserAgent(),
    data: new DataAgent(),
    code: new CodeAgent()
  };

  async processRequest(request: string) {
    // Route to appropriate agent
    const intent = await this.classifyIntent(request);

    if (intent.requiresBrowser) {
      return await this.agents.browser.handleTask(intent.task);
    }
    // ... route to other agents
  }
}
```

---

## Environment Setup

### Required API Keys

```bash
# .env.local
GOOGLE_API_KEY=your_google_ai_key          # From https://aistudio.google.com/apikey
BROWSERBASE_API_KEY=your_browserbase_key   # From https://browserbase.com
BROWSERBASE_PROJECT_ID=your_project_id
OPENAI_API_KEY=your_openai_key             # For DOM understanding (optional)

# Optional
NEXT_PUBLIC_POSTHOG_HOST=https://us.i.posthog.com
NEXT_PUBLIC_POSTHOG_KEY=your_posthog_key
EDGE_CONFIG=your_edge_config_url
```

### Installation

```bash
# Clone and setup
git clone https://github.com/your-username/your-browser
cd your-browser
pnpm install

# Configure environment
cp .env.example .env.local
# Edit .env.local with your keys

# Run locally
pnpm dev

# Build for production
pnpm build
pnpm start
```

---

## Advanced Customizations

### 1. Custom Tools for the Agent

Add specialized capabilities:

```typescript
// constants/tools.ts
export const customTools = [
  {
    name: 'extract_table',
    description: 'Extract data from HTML tables',
    parameters: { selector: 'string', headers: 'boolean' },
    execute: async (page, params) => {
      return await page.$$eval(params.selector, (rows) => {
        return rows.map(row =>
          Array.from(row.children).map(cell => cell.textContent)
        );
      });
    }
  },
  {
    name: 'wait_for_download',
    description: 'Wait for file download to complete',
    execute: async (page) => {
      const [download] = await Promise.all([
        page.waitForEvent('download'),
      ]);
      return await download.path();
    }
  }
];

// Register in agent initialization
const agent = stagehand.agent({
  // ... other config
  tools: customTools
});
```

### 2. Multi-Tab Workflows

Handle complex scenarios requiring multiple tabs:

```typescript
async function multiTabWorkflow(stagehand: Stagehand) {
  const page1 = stagehand.page;
  const page2 = await stagehand.context.newPage();

  // Tab 1: Login
  await page1.goto('https://app.example.com/login');
  await page1.fill('[name="email"]', 'user@example.com');
  await page1.fill('[name="password"]', 'password');
  await page1.click('button[type="submit"]');

  // Tab 2: Research while logged in
  await page2.goto('https://app.example.com/data');
  const data = await page2.textContent('.main-content');

  return { data };
}
```

### 3. Error Recovery and Retries

Make your browser more resilient:

```typescript
async function executeWithRetry(
  fn: () => Promise<any>,
  maxRetries = 3,
  delay = 1000
) {
  for (let i = 0; i < maxRetries; i++) {
    try {
      return await fn();
    } catch (error) {
      if (i === maxRetries - 1) throw error;

      console.log(`Attempt ${i + 1} failed, retrying...`);
      await new Promise(resolve => setTimeout(resolve, delay * (i + 1)));

      // Take screenshot for debugging
      await page.screenshot({ path: `error-${i}.png` });
    }
  }
}

// Usage
const result = await executeWithRetry(async () => {
  await page.click('.submit-button');
  await page.waitForSelector('.success-message');
  return await page.textContent('.result');
});
```

### 4. Custom Authentication Handling

Securely handle logins:

```typescript
// lib/auth-handler.ts
export class AuthHandler {
  private cookies: Map<string, any> = new Map();

  async login(page: Page, site: string) {
    const credentials = this.getCredentials(site);

    if (this.cookies.has(site)) {
      // Reuse existing session
      await page.context().addCookies(this.cookies.get(site));
    } else {
      // Fresh login
      await page.goto(credentials.loginUrl);
      await page.fill('[name="username"]', credentials.username);
      await page.fill('[name="password"]', credentials.password);
      await page.click('[type="submit"]');

      // Save cookies
      const cookies = await page.context().cookies();
      this.cookies.set(site, cookies);
    }
  }

  private getCredentials(site: string) {
    // Load from secure vault
    return JSON.parse(process.env.CREDENTIALS_VAULT)[site];
  }
}
```

---

## Deployment Options

### 1. Vercel (Recommended for Next.js)

```bash
# Install Vercel CLI
npm i -g vercel

# Deploy
vercel --prod

# Set environment variables in Vercel dashboard
```

**Important**: Set `maxDuration: 600` in route configs for long-running tasks.

### 2. Docker Container

```dockerfile
# Dockerfile
FROM node:20-alpine

WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . .
RUN npm run build

EXPOSE 3000
CMD ["npm", "start"]
```

```bash
docker build -t my-browser .
docker run -p 3000:3000 --env-file .env.local my-browser
```

### 3. Self-Hosted with PM2

```bash
# Install PM2
npm install -g pm2

# Start app
pm2 start npm --name "my-browser" -- start

# Monitor
pm2 logs my-browser
pm2 monit
```

---

## Cost Optimization Tips

1. **Session Pooling**: Reuse browser sessions for multiple tasks
2. **Regional Routing**: Use closest Browserbase region to reduce latency
3. **Smart Timeouts**: Kill long-running tasks early
4. **Caching**: Cache static data extraction results
5. **Rate Limiting**: Prevent abuse with request limits

```typescript
// lib/session-pool.ts
class SessionPool {
  private pool: Map<string, { session: any, lastUsed: number }> = new Map();
  private maxSize = 5;
  private maxAge = 600000; // 10 minutes

  async getSession(): Promise<string> {
    // Reuse existing session if available
    for (const [id, data] of this.pool.entries()) {
      if (Date.now() - data.lastUsed < this.maxAge) {
        data.lastUsed = Date.now();
        return id;
      }
    }

    // Create new session
    const session = await this.createSession();
    this.pool.set(session.id, { session, lastUsed: Date.now() });

    // Cleanup old sessions
    if (this.pool.size > this.maxSize) {
      const oldest = Array.from(this.pool.entries())
        .sort((a, b) => a[1].lastUsed - b[1].lastUsed)[0];
      await this.releaseSession(oldest[0]);
      this.pool.delete(oldest[0]);
    }

    return session.id;
  }
}
```

---

## Security Considerations

1. **Input Validation**: Sanitize user instructions to prevent injection
2. **URL Allowlisting**: Restrict domains the browser can access
3. **Rate Limiting**: Prevent DoS attacks
4. **Secrets Management**: Never expose API keys in frontend
5. **Session Isolation**: Each user gets isolated browser context

```typescript
// lib/security.ts
export function validateInstruction(instruction: string): boolean {
  // Block malicious patterns
  const blockedPatterns = [
    /javascript:/i,
    /data:text\/html/i,
    /file:\/\//i,
    /<script/i
  ];

  return !blockedPatterns.some(pattern => pattern.test(instruction));
}

export function isAllowedDomain(url: string): boolean {
  const allowed = [
    'example.com',
    'api.example.com',
    // ... your domains
  ];

  try {
    const domain = new URL(url).hostname;
    return allowed.some(d => domain.endsWith(d));
  } catch {
    return false;
  }
}
```

---

## Monitoring and Debugging

### 1. Logging Setup

```typescript
// lib/logger.ts
import pino from 'pino';

export const logger = pino({
  level: process.env.LOG_LEVEL || 'info',
  transport: {
    target: 'pino-pretty',
    options: { colorize: true }
  }
});

// Usage
logger.info({ sessionId, goal }, 'Starting agent execution');
logger.error({ error: err.message }, 'Agent failed');
```

### 2. Performance Metrics

```typescript
// Track execution metrics
const metrics = {
  sessionId: string,
  startTime: Date.now(),
  steps: 0,
  toolsUsed: [],
  errors: [],
  endTime: null,
  duration: null,
  success: boolean
};

// Export to analytics
await posthog.capture('agent_execution', metrics);
```

### 3. Screenshot Debugging

```typescript
async function debugStep(page: Page, stepNumber: number) {
  await page.screenshot({
    path: `debug/step-${stepNumber}.png`,
    fullPage: true
  });

  const html = await page.content();
  await fs.writeFile(`debug/step-${stepNumber}.html`, html);
}
```

---

## Example: Complete Custom Implementation

Here's a full example integrating this browser with your AI assistant:

```typescript
// my-ai-browser.ts
import { Stagehand } from "@browserbasehq/stagehand";
import Browserbase from "@browserbasehq/sdk";

export class AIBrowser {
  private stagehand: Stagehand | null = null;
  private sessionId: string | null = null;

  async initialize() {
    const bb = new Browserbase({ apiKey: process.env.BROWSERBASE_API_KEY });

    const session = await bb.sessions.create({
      projectId: process.env.BROWSERBASE_PROJECT_ID,
      browserSettings: {
        viewport: { width: 1920, height: 1080 },
        blockAds: true
      }
    });

    this.sessionId = session.id;

    this.stagehand = new Stagehand({
      env: "BROWSERBASE",
      browserbaseSessionID: session.id,
      modelName: "openai/gpt-4o"
    });

    await this.stagehand.init();
    return session.id;
  }

  async executeTask(instruction: string, options = {}) {
    if (!this.stagehand) await this.initialize();

    const page = this.stagehand!.page;
    const steps = [];

    // Your AI decides actions
    const plan = await yourAI.planActions(instruction);

    for (const action of plan) {
      try {
        let result;

        switch (action.type) {
          case 'navigate':
            await page.goto(action.url);
            result = { url: page.url() };
            break;

          case 'extract':
            result = await this.stagehand!.extract({
              instruction: action.what,
              schema: action.schema
            });
            break;

          case 'interact':
            await this.stagehand!.act({
              action: action.description
            });
            result = { success: true };
            break;
        }

        steps.push({ action, result, success: true });

      } catch (error) {
        steps.push({ action, error: error.message, success: false });

        // Your AI decides if to retry
        const shouldRetry = await yourAI.handleError(error, action);
        if (!shouldRetry) break;
      }
    }

    return { steps, finalState: await this.getState() };
  }

  private async getState() {
    const page = this.stagehand!.page;
    return {
      url: page.url(),
      title: await page.title(),
      screenshot: await page.screenshot({ encoding: 'base64' })
    };
  }

  async close() {
    if (this.stagehand) {
      await this.stagehand.close();
    }

    if (this.sessionId) {
      const bb = new Browserbase({ apiKey: process.env.BROWSERBASE_API_KEY });
      await bb.sessions.update(this.sessionId, {
        status: "REQUEST_RELEASE"
      });
    }
  }
}

// Usage with your AI assistant
async function main() {
  const browser = new AIBrowser();

  try {
    await browser.initialize();

    const result = await browser.executeTask(
      'Find the top 5 trending repositories on GitHub today',
      { timeout: 120000 }
    );

    console.log('Result:', result);

  } finally {
    await browser.close();
  }
}
```

---

## Next Steps

1. **Fork this repository** and customize for your needs
2. **Get API keys** from Google AI Studio and Browserbase
3. **Test locally** with `pnpm dev`
4. **Deploy** to Vercel or your preferred platform
5. **Integrate** with your AI assistant using one of the approaches above
6. **Monitor** usage and optimize costs

## Resources

- [Stagehand Documentation](https://docs.browserbase.com/stagehand)
- [Browserbase Docs](https://docs.browserbase.com)
- [Gemini API](https://ai.google.dev/gemini-api/docs)
- [Playwright Docs](https://playwright.dev)

---

## Support

For issues specific to this implementation:
- GitHub Issues: [Your Repo Issues]
- Discord: [Your Discord]

For underlying technologies:
- Browserbase: support@browserbase.com
- Stagehand: GitHub Issues on browserbase/stagehand
