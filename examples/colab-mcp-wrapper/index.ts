/**
 * Google Colab MCP Wrapper for Pi
 * 
 * Wraps Google's colab-mcp server as a Pi extension.
 * 
 * Prerequisites:
 *   git clone https://github.com/googlecolab/colab-mcp.git D:/colab-mcp
 *   cd D:/colab-mcp && uv sync
 * 
 * Usage:
 *   pi -e "path/to/index.ts"
 * 
 * Commands:
 *   /colab-start   - Start server and connect
 *   /colab-stop    - Stop server
 *   /colab-status  - Show connection status
 * 
 * Tools (after connecting):
 *   colab_connect  - Open browser connection
 *   colab_execute  - Execute Python code
 *   colab_status   - Show status and tools
 */

import type { ExtensionAPI } from "@mariozechner/pi-coding-agent";
import { Type } from "@sinclair/typebox";

// Debug flag - set to false in production
const DEBUG = true;

// ============================================================================
// MCP Configuration
// ============================================================================

const MCP_CONFIG = {
  command: "uv",
  args: ["run", "colab-mcp"],
  cwd: "D:/colab-mcp",
  protocolVersion: "2024-11-05",
  clientName: "pi-colab-mcp",
  clientVersion: "1.0.0",
};

// ============================================================================
// MCP Client Class
// ============================================================================

interface MCPMessage {
  jsonrpc: "2.0";
  id?: number;
  method?: string;
  params?: Record<string, unknown>;
  result?: unknown;
  error?: { code: number; message: string };
}

interface MCPTool {
  name: string;
  description?: string;
  inputSchema: { type: "object"; properties?: Record<string, unknown>; required?: string[] };
}

interface PendingRequest {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  method: string;
  timeout: ReturnType<typeof setTimeout>;
}

class ColabMCPClient {
  private process: ReturnType<typeof import("node:child_process").spawn> | null = null;
  private stdoutBuffer = "";
  private messageId = 0;
  private pendingRequests = new Map<number, PendingRequest>();
  private tools: MCPTool[] = [];
  private _connected = false;
  private notifyFn: (msg: string, type: string) => void = () => {};

  get connected(): boolean {
    return this._connected;
  }

  get availableTools(): MCPTool[] {
    return this.tools;
  }

  setNotifier(fn: (msg: string, type: string) => void): void {
    this.notifyFn = fn;
  }

  private log(level: "debug" | "info" | "error", msg: string): void {
    const entry = `[${level.toUpperCase()}] ${msg}`;
    if (level === "debug" && !DEBUG) return;
    console.log(entry);
  }

  async start(): Promise<boolean> {
    if (this.process) {
      this.stop();
      await new Promise(r => setTimeout(r, 500));
    }

    this.log("info", "Starting Colab MCP server...");
    this.notifyFn("Starting Colab MCP server...", "info");

    return new Promise((resolve) => {
      try {
        const { spawn } = require("node:child_process");
        this.process = spawn(MCP_CONFIG.command, MCP_CONFIG.args, {
          cwd: MCP_CONFIG.cwd,
          stdio: ["pipe", "pipe", "pipe"],
          shell: false,
        });

        const proc = this.process;

        proc.stdout?.on("data", (data: Buffer) => {
          this.handleStdout(data.toString());
        });

        proc.stderr?.on("data", (data: Buffer) => {
          const text = data.toString();
          const lines = text.split("\n");
          for (const line of lines) {
            if (line.trim()) {
              try {
                JSON.parse(line);
              } catch {
                const clean = line.replace(/\x1b\[\d+m/g, "").trim();
                if (clean && !clean.includes("INFO")) {
                  this.log("debug", clean.slice(0, 100));
                }
              }
            }
          }
        });

        proc.on("error", (err: Error) => {
          this.log("error", `Process error: ${err.message}`);
          this._connected = false;
          resolve(false);
        });

        proc.on("exit", (code: number | null) => {
          this.log("info", `Process exited with code ${code}`);
          this._connected = false;
          this.cleanup();
        });

        setTimeout(async () => {
          const success = await this.initialize();
          if (success) {
            this._connected = true;
            this.notifyFn(`Colab MCP ready. ${this.tools.length} tools available.`, "success");
            this.log("info", `Connected! ${this.tools.length} tools loaded`);
            resolve(true);
          } else {
            this._connected = false;
            resolve(false);
          }
        }, 2000);

      } catch (err) {
        this.log("error", `Failed to start: ${(err as Error).message}`);
        resolve(false);
      }
    });
  }

  stop(): void {
    if (this.process) {
      this.log("info", "Stopping Colab MCP server...");
      this.process.kill();
      this.process = null;
    }
    this._connected = false;
    this.cleanup();
  }

  private cleanup(): void {
    for (const [id, req] of this.pendingRequests) {
      clearTimeout(req.timeout);
      req.reject(new Error("Connection closed"));
    }
    this.pendingRequests.clear();
    this.tools = [];
    this.stdoutBuffer = "";
  }

  private handleStdout(data: string): void {
    this.stdoutBuffer += data;

    while (this.stdoutBuffer.includes("\n")) {
      const idx = this.stdoutBuffer.indexOf("\n");
      const line = this.stdoutBuffer.slice(0, idx);
      this.stdoutBuffer = this.stdoutBuffer.slice(idx + 1);

      if (line.trim()) {
        try {
          const msg: MCPMessage = JSON.parse(line);
          this.handleMessage(msg);
        } catch {}
      }
    }
  }

  private handleMessage(msg: MCPMessage): void {
    if (msg.id !== undefined && this.pendingRequests.has(msg.id)) {
      const pending = this.pendingRequests.get(msg.id)!;
      clearTimeout(pending.timeout);
      this.pendingRequests.delete(msg.id);

      if (msg.error) {
        pending.reject(new Error(msg.error.message));
      } else {
        pending.resolve(msg.result);
      }
    }
  }

  private async initialize(): Promise<boolean> {
    try {
      const result = await this.sendRequest("initialize", {
        protocolVersion: MCP_CONFIG.protocolVersion,
        capabilities: {},
        clientInfo: { name: MCP_CONFIG.clientName, version: MCP_CONFIG.clientVersion },
      });

      this.log("debug", `Initialize result: ${JSON.stringify(result).slice(0, 100)}`);

      this.sendNotification("initialized", {});
      await new Promise(r => setTimeout(r, 500));

      const toolResult = await this.sendRequest("tools/list", {}) as { tools?: MCPTool[] };
      this.tools = toolResult.tools || [];

      this.log("info", `Loaded ${this.tools.length} tools: ${this.tools.map(t => t.name).join(", ")}`);

      return true;
    } catch (err) {
      this.log("error", `Initialize failed: ${(err as Error).message}`);
      return false;
    }
  }

  private sendRequest(method: string, params: Record<string, unknown>): Promise<unknown> {
    return new Promise((resolve, reject) => {
      if (!this.process?.stdin) {
        reject(new Error("MCP process not running"));
        return;
      }

      const id = ++this.messageId;
      const timeout = setTimeout(() => {
        if (this.pendingRequests.has(id)) {
          this.pendingRequests.delete(id);
          reject(new Error(`Request ${method} timed out after 30s`));
        }
      }, 30000);

      this.pendingRequests.set(id, { resolve, reject, method, timeout });

      const message: MCPMessage = { jsonrpc: "2.0", id, method, params };
      this.process.stdin.write(JSON.stringify(message) + "\n");
    });
  }

  private sendNotification(method: string, params: Record<string, unknown>): void {
    if (!this.process?.stdin) return;
    const message: MCPMessage = { jsonrpc: "2.0", method, params };
    this.process.stdin.write(JSON.stringify(message) + "\n");
  }

  async callTool(name: string, args: Record<string, unknown>): Promise<unknown> {
    if (!this._connected) {
      throw new Error("Not connected");
    }
    return this.sendRequest("tools/call", { name, arguments: args });
  }
}

// ============================================================================
// Extension
// ============================================================================

const client = new ColabMCPClient();

export default function (pi: ExtensionAPI) {
  if (DEBUG) console.log("[colab-wrapper] Extension starting...");

  client.setNotifier((msg, type) => {
    pi.sendMessage({
      type: "ui_notification",
      message: msg,
      notifyType: type as "info" | "success" | "warning" | "error",
    });
  });

  // --------------------------------------------------------------------------
  // Tools
  // --------------------------------------------------------------------------

  pi.registerTool({
    name: "colab_connect",
    label: "Connect to Colab",
    description: "Opens a browser connection to Google Colab. Once connected, you can execute code in the Colab session.",
    parameters: Type.Object({}),
    async execute(_toolCallId, _params, _signal, onUpdate) {
      onUpdate?.({ content: [{ type: "text", text: "Connecting to Colab..." }] });

      if (!client.connected) {
        return {
          content: [{ type: "text", text: "Colab MCP not connected. Use /colab-start first." }],
          isError: true,
        };
      }

      try {
        const result = await client.callTool("open_colab_browser_connection", {}) as {
          content?: Array<{ type: string; text?: string }>;
          structuredContent?: { result?: boolean };
        };

        const success = result?.structuredContent?.result ?? result?.content?.[0]?.text === "true";
        return {
          content: [{
            type: "text",
            text: success
              ? "Connected to Colab! You can now execute code."
              : "Connection initiated. Check Colab browser for approval.",
          }],
        };
      } catch (err) {
        return { content: [{ type: "text", text: `Error: ${(err as Error).message}` }], isError: true };
      }
    },
  });

  pi.registerTool({
    name: "colab_execute",
    label: "Execute in Colab",
    description: "Execute Python code in the connected Colab session.",
    parameters: Type.Object({
      code: Type.String({ description: "Python code to execute in Colab" }),
    }),
    async execute(_toolCallId, params, _signal, onUpdate) {
      if (!client.connected) {
        return {
          content: [{ type: "text", text: "Not connected to Colab. Use /colab-start first." }],
          isError: true,
        };
      }

      onUpdate?.({ content: [{ type: "text", text: `Executing: ${params.code.slice(0, 50)}...` }] });

      try {
        // Add cell
        const cell = await client.callTool("add_code_cell", {
          cellIndex: 0,
          language: "python",
          code: params.code,
        }) as { structuredContent?: { newCellId?: string } };

        const cellId = cell?.structuredContent?.newCellId;
        if (!cellId) {
          return { content: [{ type: "text", text: "Failed to create cell" }], isError: true };
        }

        // Run cell
        const result = await client.callTool("run_code_cell", { cellId }) as {
          structuredContent?: { cell?: { outputs?: Array<{ text?: string[]; error?: string[] }> } };
        };

        const outputs = result?.structuredContent?.cell?.outputs || [];
        let text = "";
        for (const out of outputs) {
          if (out.text) text += out.text.join("");
          if (out.error) text += "ERROR: " + out.error.join("");
        }

        return { content: [{ type: "text", text: text || "(no output)" }] };
      } catch (err) {
        return { content: [{ type: "text", text: `Error: ${(err as Error).message}` }], isError: true };
      }
    },
  });

  pi.registerTool({
    name: "colab_status",
    label: "Colab Status",
    description: "Show Colab MCP connection status and available tools.",
    parameters: Type.Object({}),
    async execute(_toolCallId, _params, _signal, onUpdate) {
      onUpdate?.({ content: [{ type: "text", text: "Checking status..." }] });

      if (!client.connected) {
        return {
          content: [{ type: "text", text: "Colab MCP: Not connected\n\nRun /colab-start to connect." }],
        };
      }

      const tools = client.availableTools || [];
      const toolList = tools.map(t => `  - ${t.name}: ${t.description || "No description"}`).join("\n");

      return {
        content: [{
          type: "text",
          text: `Colab MCP: Connected\n\nAvailable tools (${tools.length}):\n${toolList || "  (none)"}`,
        }],
      };
    },
  });

  // --------------------------------------------------------------------------
  // Commands
  // --------------------------------------------------------------------------

  pi.registerCommand("colab-start", {
    description: "Start Colab MCP server and connect",
    async handler() {
      if (client.connected) {
        pi.sendMessage({ type: "ui_notification", message: "Colab MCP already running", notifyType: "info" });
        return;
      }
      await client.start();
    },
  });

  pi.registerCommand("colab-stop", {
    description: "Stop Colab MCP server",
    async handler() {
      client.stop();
      pi.sendMessage({ type: "ui_notification", message: "Colab MCP stopped", notifyType: "info" });
    },
  });

  pi.registerCommand("colab-status", {
    description: "Show Colab MCP connection status",
    async handler() {
      if (client.connected) {
        const tools = client.availableTools || [];
        pi.sendMessage({
          type: "ui_notification",
          message: `Connected. ${tools.length} tools: ${tools.map(t => t.name).join(", ")}`,
          notifyType: "success",
        });
      } else {
        pi.sendMessage({
          type: "ui_notification",
          message: "Not connected. Run /colab-start first.",
          notifyType: "warning",
        });
      }
    },
  });

  // --------------------------------------------------------------------------
  // Session Events
  // --------------------------------------------------------------------------

  pi.on("session_start", async () => {
    if (DEBUG) console.log("[colab-wrapper] Session starting...");
    pi.sendMessage({
      type: "ui_notification",
      message: "Colab MCP wrapper loaded. Run /colab-start to connect.",
      notifyType: "info",
    });
  });

  pi.on("session_shutdown", async () => {
    if (DEBUG) console.log("[colab-wrapper] Session shutting down...");
    client.stop();
  });

  if (DEBUG) console.log("[colab-wrapper] Extension fully loaded!");
}
