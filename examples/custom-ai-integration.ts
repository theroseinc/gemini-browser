/**
 * Example: Integrating the Browser with Your Custom AI Assistant
 *
 * This file demonstrates three different approaches to integrate
 * this browser automation system with your own AI assistant.
 */

import { Stagehand } from "@browserbasehq/stagehand";
import Browserbase from "@browserbasehq/sdk";

// ============================================================================
// APPROACH 1: Simple REST API Client
// ============================================================================
// Use the deployed browser as a microservice

export class BrowserAPIClient {
  constructor(private baseUrl: string = "http://localhost:3000") {}

  async runTask(instruction: string): Promise<BrowserTaskResult> {
    // Step 1: Create browser session
    const sessionResponse = await fetch(`${this.baseUrl}/api/session`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ timezone: "PST" }),
    });

    const { sessionId, sessionUrl } = await sessionResponse.json();

    console.log(`📺 Watch live: ${sessionUrl}`);

    // Step 2: Execute task with Server-Sent Events
    return new Promise((resolve, reject) => {
      const eventSource = new EventSource(
        `${this.baseUrl}/api/agent/stream?sessionId=${sessionId}&goal=${encodeURIComponent(instruction)}`
      );

      const result: BrowserTaskResult = {
        sessionId,
        sessionUrl,
        steps: [],
        logs: [],
        success: false,
      };

      eventSource.addEventListener("start", (e) => {
        const data = JSON.parse((e as MessageEvent).data);
        console.log("🚀 Agent started:", data.model);
      });

      eventSource.addEventListener("log", (e) => {
        const log = JSON.parse((e as MessageEvent).data);
        result.logs.push(log.message);
        console.log("💭", log.message);
      });

      eventSource.addEventListener("step", (e) => {
        const step = JSON.parse((e as MessageEvent).data);
        result.steps.push(step);
        console.log(`📍 Step ${step.stepNumber}:`, step.text);
      });

      eventSource.addEventListener("done", (e) => {
        const data = JSON.parse((e as MessageEvent).data);
        result.success = data.success;
        result.finalMessage = data.finalMessage;
        eventSource.close();
        console.log("✅ Task completed!");
        resolve(result);
      });

      eventSource.addEventListener("error", (e) => {
        eventSource.close();
        console.error("❌ Task failed");
        reject(new Error("Agent execution failed"));
      });

      // Timeout after 10 minutes
      setTimeout(() => {
        eventSource.close();
        reject(new Error("Task timed out"));
      }, 10 * 60 * 1000);
    });
  }

  async endSession(sessionId: string) {
    await fetch(`${this.baseUrl}/api/session`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId }),
    });
  }
}

interface BrowserTaskResult {
  sessionId: string;
  sessionUrl: string;
  steps: any[];
  logs: string[];
  success: boolean;
  finalMessage?: string;
}

// Usage Example 1:
async function example1() {
  const browser = new BrowserAPIClient("https://your-browser.vercel.app");

  const result = await browser.runTask(
    "Go to GitHub trending and find the top Python project"
  );

  console.log("Final answer:", result.finalMessage);
  console.log("Watch replay:", result.sessionUrl);
}

// ============================================================================
// APPROACH 2: Direct Stagehand Integration
// ============================================================================
// Embed browser automation directly in your AI assistant

export class AIAssistantWithBrowser {
  private openaiApiKey: string;
  private browserbaseApiKey: string;
  private browserbaseProjectId: string;

  constructor(config: {
    openaiApiKey: string;
    browserbaseApiKey: string;
    browserbaseProjectId: string;
  }) {
    this.openaiApiKey = config.openaiApiKey;
    this.browserbaseApiKey = config.browserbaseApiKey;
    this.browserbaseProjectId = config.browserbaseProjectId;
  }

  async chat(userMessage: string): Promise<string> {
    // Your AI determines if browser is needed
    const intent = await this.analyzeIntent(userMessage);

    if (intent.requiresBrowser) {
      return await this.executeBrowserTask(intent.browserTask);
    } else {
      return await this.regularChat(userMessage);
    }
  }

  private async analyzeIntent(
    message: string
  ): Promise<{ requiresBrowser: boolean; browserTask?: string }> {
    // Use your AI to determine if browser is needed
    // This is a simplified example - use your actual AI here

    const browserKeywords = [
      "search",
      "find on",
      "browse",
      "website",
      "check price",
      "look up",
    ];

    const needsBrowser = browserKeywords.some((keyword) =>
      message.toLowerCase().includes(keyword)
    );

    return {
      requiresBrowser: needsBrowser,
      browserTask: needsBrowser ? message : undefined,
    };
  }

  private async executeBrowserTask(task: string): Promise<string> {
    console.log("🌐 Launching browser for task:", task);

    // Create Browserbase session
    const bb = new Browserbase({ apiKey: this.browserbaseApiKey });
    const session = await bb.sessions.create({
      projectId: this.browserbaseProjectId,
      browserSettings: {
        viewport: { width: 1920, height: 1080 },
        blockAds: true,
      },
    });

    try {
      // Initialize Stagehand
      const stagehand = new Stagehand({
        env: "BROWSERBASE",
        browserbaseSessionID: session.id,
        modelName: "openai/gpt-4o",
        modelClientOptions: {
          apiKey: this.openaiApiKey,
        },
      });

      await stagehand.init();

      // Execute the task
      const result = await stagehand.act({
        action: task,
      });

      // Extract information if needed
      const extractedData = await stagehand.extract({
        instruction: "Extract the main information from this page",
        schema: {
          mainInfo: "string",
          additionalDetails: "string",
        },
      });

      // Close browser
      await stagehand.close();

      // Format response using your AI
      return this.formatBrowserResponse(extractedData);
    } finally {
      // Release session
      await bb.sessions.update(session.id, {
        status: "REQUEST_RELEASE",
      });
    }
  }

  private async regularChat(message: string): Promise<string> {
    // Your normal AI chat logic here
    return `Regular response to: ${message}`;
  }

  private async formatBrowserResponse(data: any): Promise<string> {
    // Use your AI to format the browser results nicely
    return JSON.stringify(data, null, 2);
  }
}

// Usage Example 2:
async function example2() {
  const assistant = new AIAssistantWithBrowser({
    openaiApiKey: process.env.OPENAI_API_KEY!,
    browserbaseApiKey: process.env.BROWSERBASE_API_KEY!,
    browserbaseProjectId: process.env.BROWSERBASE_PROJECT_ID!,
  });

  const response = await assistant.chat(
    "Find the current price of Bitcoin on CoinMarketCap"
  );
  console.log(response);
}

// ============================================================================
// APPROACH 3: Browser as a Tool/Function for Your AI
// ============================================================================
// Make browser available as a function-calling tool

export class BrowserTool {
  name = "web_browser";
  description =
    "Control a real web browser to navigate websites, click buttons, fill forms, and extract information. Use this when you need to interact with websites or get real-time web data.";

  parameters = {
    type: "object",
    properties: {
      instruction: {
        type: "string",
        description:
          "What you want to do in the browser (e.g., 'Go to example.com and click the login button')",
      },
      extractSchema: {
        type: "object",
        description:
          "Optional: JSON schema of data to extract from the final page",
      },
    },
    required: ["instruction"],
  };

  async execute(params: {
    instruction: string;
    extractSchema?: object;
  }): Promise<BrowserToolResult> {
    const bb = new Browserbase({
      apiKey: process.env.BROWSERBASE_API_KEY!,
    });

    const session = await bb.sessions.create({
      projectId: process.env.BROWSERBASE_PROJECT_ID!,
      keepAlive: true,
    });

    try {
      const stagehand = new Stagehand({
        env: "BROWSERBASE",
        browserbaseSessionID: session.id,
        modelName: "openai/gpt-4o",
        modelClientOptions: {
          apiKey: process.env.OPENAI_API_KEY,
        },
      });

      await stagehand.init();

      // Perform the action
      await stagehand.act({ action: params.instruction });

      // Extract data if schema provided
      let extractedData = null;
      if (params.extractSchema) {
        extractedData = await stagehand.extract({
          instruction: "Extract data matching the schema",
          schema: params.extractSchema,
        });
      }

      // Get current state
      const page = stagehand.page;
      const currentUrl = page.url();
      const pageTitle = await page.title();

      await stagehand.close();

      return {
        success: true,
        currentUrl,
        pageTitle,
        extractedData,
        sessionId: session.id,
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
      };
    } finally {
      await bb.sessions.update(session.id, {
        status: "REQUEST_RELEASE",
      });
    }
  }
}

interface BrowserToolResult {
  success: boolean;
  currentUrl?: string;
  pageTitle?: string;
  extractedData?: any;
  sessionId?: string;
  error?: string;
}

// Usage Example 3: With OpenAI Function Calling
async function example3() {
  // This example shows how to integrate with OpenAI's function calling
  // You can adapt this for Anthropic Claude, Google Gemini, or any other AI

  const browserTool = new BrowserTool();

  // Your AI assistant configuration
  const tools = [
    {
      type: "function",
      function: {
        name: browserTool.name,
        description: browserTool.description,
        parameters: browserTool.parameters,
      },
    },
  ];

  // Simulated AI conversation
  const userMessage = "What's the current stock price of Apple?";

  // Your AI decides to use the browser tool
  const toolCall = {
    function: {
      name: "web_browser",
      arguments: JSON.stringify({
        instruction:
          "Go to Yahoo Finance and find Apple (AAPL) stock price",
        extractSchema: {
          symbol: "string",
          price: "number",
          change: "string",
        },
      }),
    },
  };

  // Execute the tool
  const result = await browserTool.execute(
    JSON.parse(toolCall.function.arguments)
  );

  console.log("Browser result:", result);

  // Your AI uses this result to formulate final response
  return `The current Apple stock price is $${result.extractedData.price}`;
}

// ============================================================================
// APPROACH 4: Custom Agent Loop with Your AI
// ============================================================================
// Build your own agent execution loop with custom AI

export class CustomBrowserAgent {
  private stagehand: Stagehand | null = null;
  private sessionId: string | null = null;

  async initialize() {
    const bb = new Browserbase({
      apiKey: process.env.BROWSERBASE_API_KEY!,
    });

    const session = await bb.sessions.create({
      projectId: process.env.BROWSERBASE_PROJECT_ID!,
      browserSettings: {
        viewport: { width: 1920, height: 1080 },
      },
    });

    this.sessionId = session.id;

    this.stagehand = new Stagehand({
      env: "BROWSERBASE",
      browserbaseSessionID: session.id,
      modelName: "openai/gpt-4o",
      modelClientOptions: {
        apiKey: process.env.OPENAI_API_KEY,
      },
    });

    await this.stagehand.init();
  }

  async executeWithCustomAI(goal: string, yourAI: any) {
    if (!this.stagehand) await this.initialize();

    const page = this.stagehand!.page;
    const maxSteps = 50;
    const history: any[] = [];

    for (let step = 0; step < maxSteps; step++) {
      // Get current page state
      const screenshot = await page.screenshot({ encoding: "base64" });
      const url = page.url();
      const html = await page.content();

      // Ask YOUR AI what to do next
      const decision = await yourAI.decide({
        goal,
        currentState: {
          url,
          screenshot,
          htmlPreview: html.substring(0, 2000),
        },
        history,
      });

      console.log(`Step ${step + 1}:`, decision.reasoning);

      // Execute the decision
      try {
        if (decision.type === "navigate") {
          await page.goto(decision.url);
        } else if (decision.type === "click") {
          await this.stagehand!.act({
            action: `click on ${decision.target}`,
          });
        } else if (decision.type === "type") {
          await page.fill(decision.selector, decision.text);
        } else if (decision.type === "extract") {
          const data = await this.stagehand!.extract({
            instruction: decision.what,
            schema: decision.schema,
          });
          history.push({ step, action: "extract", result: data });
        } else if (decision.type === "complete") {
          console.log("✅ Goal achieved!");
          return {
            success: true,
            result: decision.result,
            steps: history,
          };
        }

        history.push({ step, action: decision });
      } catch (error) {
        console.error(`Step ${step + 1} failed:`, error);
        history.push({ step, action: decision, error });

        // Ask AI if it wants to retry or abort
        const shouldContinue = await yourAI.handleError(error, decision);
        if (!shouldContinue) break;
      }

      // Small delay between actions
      await new Promise((resolve) => setTimeout(resolve, 500));
    }

    return {
      success: false,
      result: "Max steps reached without completing goal",
      steps: history,
    };
  }

  async close() {
    if (this.stagehand) {
      await this.stagehand.close();
    }

    if (this.sessionId) {
      const bb = new Browserbase({
        apiKey: process.env.BROWSERBASE_API_KEY!,
      });
      await bb.sessions.update(this.sessionId, {
        status: "REQUEST_RELEASE",
      });
    }
  }
}

// Mock AI for demonstration (replace with your actual AI)
class MockAI {
  async decide(context: any) {
    // Your AI logic here
    // This is just a simple example
    if (!context.history.length) {
      return {
        type: "navigate",
        url: "https://example.com",
        reasoning: "Starting by navigating to the target site",
      };
    }

    return {
      type: "complete",
      result: "Task completed",
      reasoning: "Goal achieved",
    };
  }

  async handleError(error: any, decision: any) {
    return false; // Don't retry in this simple example
  }
}

// Usage Example 4:
async function example4() {
  const agent = new CustomBrowserAgent();
  const yourAI = new MockAI();

  try {
    await agent.initialize();

    const result = await agent.executeWithCustomAI(
      "Find the latest blog post on example.com",
      yourAI
    );

    console.log("Result:", result);
  } finally {
    await agent.close();
  }
}

// ============================================================================
// Run Examples
// ============================================================================

async function main() {
  console.log("Choose an example to run:");
  console.log("1. Simple REST API Client");
  console.log("2. Direct Stagehand Integration");
  console.log("3. Browser as a Tool");
  console.log("4. Custom Agent Loop");

  const choice = process.argv[2] || "1";

  switch (choice) {
    case "1":
      await example1();
      break;
    case "2":
      await example2();
      break;
    case "3":
      await example3();
      break;
    case "4":
      await example4();
      break;
    default:
      console.log("Invalid choice");
  }
}

// Uncomment to run:
// main().catch(console.error);

export { example1, example2, example3, example4 };
