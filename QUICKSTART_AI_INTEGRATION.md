# Quick Start: Integrate Browser with Your AI Assistant

This guide gets you up and running in 10 minutes.

## Prerequisites

- Node.js 18+
- Google AI API Key ([Get it here](https://aistudio.google.com/apikey))
- Browserbase Account ([Sign up here](https://browserbase.com))
- Your AI assistant/framework

## Step 1: Setup (2 minutes)

```bash
# Clone the repository
git clone https://github.com/your-repo/gemini-browser
cd gemini-browser

# Install dependencies
pnpm install

# Configure environment
cp .env.example .env.local
```

Edit `.env.local`:
```env
GOOGLE_API_KEY=your_google_key
BROWSERBASE_API_KEY=your_browserbase_key
BROWSERBASE_PROJECT_ID=your_project_id
OPENAI_API_KEY=your_openai_key  # Optional, for DOM understanding
```

## Step 2: Test the Browser (2 minutes)

```bash
# Start development server
pnpm dev

# Open browser
open http://localhost:3000
```

Try a test command: "What's the price of Bitcoin?"

## Step 3: Choose Your Integration Method

### Option A: Use as REST API (Easiest)

Deploy the browser and call it from your AI:

```typescript
// your-ai-assistant.ts
async function useBrowser(task: string) {
  const response = await fetch('https://your-browser.vercel.app/api/session', {
    method: 'POST',
    body: JSON.stringify({ timezone: 'PST' })
  });

  const { sessionId } = await response.json();

  const eventSource = new EventSource(
    `https://your-browser.vercel.app/api/agent/stream?sessionId=${sessionId}&goal=${task}`
  );

  return new Promise((resolve) => {
    eventSource.addEventListener('done', (e) => {
      const result = JSON.parse(e.data);
      resolve(result.finalMessage);
      eventSource.close();
    });
  });
}

// Use in your AI
const answer = await useBrowser('Find NVIDIA stock price');
console.log(answer);
```

**Deploy to Vercel:**
```bash
vercel --prod
```

### Option B: Direct Integration (Most Control)

Install Stagehand in your AI project:

```bash
# In your AI project
npm install @browserbasehq/stagehand @browserbasehq/sdk playwright-core
```

```typescript
// your-ai-project/browser-helper.ts
import { Stagehand } from "@browserbasehq/stagehand";
import Browserbase from "@browserbasehq/sdk";

export async function browsWeb(instruction: string) {
  // Create session
  const bb = new Browserbase({ apiKey: process.env.BROWSERBASE_API_KEY });
  const session = await bb.sessions.create({
    projectId: process.env.BROWSERBASE_PROJECT_ID
  });

  // Initialize Stagehand
  const stagehand = new Stagehand({
    env: "BROWSERBASE",
    browserbaseSessionID: session.id,
    modelName: "openai/gpt-4o",
    modelClientOptions: { apiKey: process.env.OPENAI_API_KEY }
  });

  await stagehand.init();

  // Do the task
  await stagehand.act({ action: instruction });

  // Extract result
  const data = await stagehand.extract({
    instruction: "Get the main information",
    schema: { answer: "string" }
  });

  // Cleanup
  await stagehand.close();
  await bb.sessions.update(session.id, { status: "REQUEST_RELEASE" });

  return data.answer;
}

// Use in your AI
const result = await browsWeb('Go to example.com and get the title');
```

### Option C: As a Tool/Function (Best for Function-Calling AIs)

```typescript
// tools/browser.ts
export const browserTool = {
  name: 'web_browser',
  description: 'Browse websites and extract information',
  parameters: {
    type: 'object',
    properties: {
      task: { type: 'string', description: 'What to do in the browser' }
    },
    required: ['task']
  },
  execute: async ({ task }) => {
    // Use Option A or B code here
    return await browsWeb(task);
  }
};

// Register with your AI (OpenAI example)
const response = await openai.chat.completions.create({
  model: 'gpt-4',
  messages: [{ role: 'user', content: 'What is the Bitcoin price?' }],
  tools: [browserTool],
  tool_choice: 'auto'
});

// If AI calls the tool
if (response.choices[0].message.tool_calls) {
  const call = response.choices[0].message.tool_calls[0];
  const result = await browserTool.execute(JSON.parse(call.function.arguments));
}
```

## Step 4: Test Your Integration (2 minutes)

Create a test file:

```typescript
// test-integration.ts
import { browsWeb } from './browser-helper';

async function test() {
  try {
    console.log('Testing browser integration...');

    const result = await browsWeb(
      'Go to GitHub trending and get the #1 repository name'
    );

    console.log('✅ Success!');
    console.log('Result:', result);

  } catch (error) {
    console.error('❌ Failed:', error);
  }
}

test();
```

Run it:
```bash
npx tsx test-integration.ts
```

## Common Use Cases

### 1. Web Search & Scraping
```typescript
const data = await browsWeb('Search Google for "best AI tools 2025" and get top 3 results');
```

### 2. Form Filling
```typescript
const result = await browsWeb('Go to example.com/contact and fill the form with name "John"');
```

### 3. Data Extraction
```typescript
const prices = await browsWeb('Go to Amazon and find prices for iPhone 15');
```

### 4. Monitoring
```typescript
const status = await browsWeb('Check if example.com is showing any error messages');
```

### 5. Interactive Tasks
```typescript
const score = await browsWeb('Play 2048 on 2048.org for 10 moves and tell me the score');
```

## Advanced: Custom Agent Loop

For maximum control, implement your own decision loop:

```typescript
import { Stagehand } from "@browserbasehq/stagehand";

async function customLoop(goal: string) {
  const stagehand = new Stagehand({...});
  await stagehand.init();

  const page = stagehand.page;

  for (let step = 0; step < 50; step++) {
    // Get current state
    const screenshot = await page.screenshot();
    const url = page.url();

    // Your AI decides what to do
    const decision = await yourAI.decide({
      goal,
      screenshot,
      url
    });

    // Execute decision
    if (decision.type === 'click') {
      await page.click(decision.selector);
    } else if (decision.type === 'navigate') {
      await page.goto(decision.url);
    } else if (decision.type === 'done') {
      return decision.result;
    }
  }
}
```

## Troubleshooting

### "Session creation failed"
- Check your Browserbase API key and project ID
- Verify you have credits in your Browserbase account

### "Agent times out"
- Increase timeout in route.ts (line 49): `10 * 60 * 1000` → `20 * 60 * 1000`
- Simplify the task or break it into smaller steps

### "Cannot find module @browserbasehq/stagehand"
```bash
pnpm install @browserbasehq/stagehand@github:browserbase/stagehand#cheetah
```

### "Browser is blocked from navigating to X"
Edit `app/api/agent/stream/route.ts` line 140 to remove the URL from blocked list

## Cost Estimates

- **Browserbase**: ~$0.02 per minute of browser time
- **Google AI (Gemini)**: ~$0.01 per task
- **OpenAI (GPT-4o)**: ~$0.02 per task (for DOM understanding)

**Typical task**: $0.05 - $0.15

## Next Steps

1. ✅ Test basic integration
2. 📊 Add error handling and retries
3. 💾 Implement result caching
4. 📈 Add monitoring/logging
5. 🚀 Deploy to production

## Resources

- [Full Integration Guide](./CUSTOM_BROWSER_GUIDE.md)
- [Code Examples](./examples/custom-ai-integration.ts)
- [Stagehand Docs](https://docs.browserbase.com/stagehand)
- [Browserbase Dashboard](https://browserbase.com/dashboard)

## Get Help

- Check [examples/custom-ai-integration.ts](./examples/custom-ai-integration.ts) for full code
- Read [CUSTOM_BROWSER_GUIDE.md](./CUSTOM_BROWSER_GUIDE.md) for detailed explanations
- Open an issue on GitHub

---

**Built with**: Next.js, Stagehand, Browserbase, Gemini AI
