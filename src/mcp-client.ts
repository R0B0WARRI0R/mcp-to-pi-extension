/**
 * MCP to Pi Extension - Core MCP Client
 * 
 * Generic MCP client that can connect to any MCP server over stdio.
 */

import { spawn, ChildProcess } from "node:child_process";
import type {
  MCPClientConfig,
  MCPClientOptions,
  MCPMessage,
  MCPServerCapabilities,
  MCPTool,
  MCPToolListResult,
  MCPToolCallResult,
  PendingRequest,
  PiNotifier,
} from "./types.js";

// ============================================================================
// MCP Client Class
// ============================================================================

export class MCPClient {
  private process: ChildProcess | null = null;
  private stdoutBuffer = "";
  private messageId = 0;
  private pendingRequests = new Map<number, PendingRequest>();
  private tools: MCPTool[] = [];
  private _connected = false;
  private _initialized = false;
  
  private config: Required<MCPClientConfig>;
  private notifier?: PiNotifier;
  private logger?: (level: "debug" | "info" | "error", message: string) => void;

  // --------------------------------------------------------------------------
  // Constructor & Configuration
  // --------------------------------------------------------------------------

  constructor(options: MCPClientOptions) {
    this.config = {
      protocolVersion: "2024-11-05",
      clientName: "pi-mcp-client",
      clientVersion: "1.0.0",
      timeout: 30000,
      ...options.config,
    };
    this.notifier = options.onNotify;
    this.logger = options.onLog;
  }

  // --------------------------------------------------------------------------
  // Public State Getters
  // --------------------------------------------------------------------------

  get connected(): boolean {
    return this._connected;
  }

  get initialized(): boolean {
    return this._initialized;
  }

  get availableTools(): MCPTool[] {
    return this.tools;
  }

  // --------------------------------------------------------------------------
  // Logging & Notifications
  // --------------------------------------------------------------------------

  private log(level: "debug" | "info" | "error", message: string): void {
    const entry = `[${level.toUpperCase()}] ${message}`;
    this.logger?.(level, entry);
    if (level === "debug") {
      console.log(entry);
    } else if (level === "info") {
      console.log(entry);
    } else if (level === "error") {
      console.error(entry);
      this.notifier?.(message, "error");
    }
  }

  private notify(message: string, type: "info" | "success" | "warning" | "error" = "info"): void {
    this.notifier?.(message, type);
  }

  // --------------------------------------------------------------------------
  // Connection Management
  // --------------------------------------------------------------------------

  /**
   * Start the MCP server and establish connection
   */
  async start(): Promise<boolean> {
    if (this.process) {
      this.log("info", "Already running, stopping first...");
      this.stop();
      await new Promise(r => setTimeout(r, 500));
    }

    this.log("info", `Starting MCP server: ${this.config.command} ${this.config.args.join(" ")}`);
    this.notify("Starting MCP server...", "info");

    return new Promise((resolve) => {
      try {
        this.process = spawn(this.config.command, this.config.args, {
          cwd: this.config.cwd,
          stdio: ["pipe", "pipe", "pipe"],
          shell: false,
        });

        const proc = this.process;

        // Handle stdout - JSON-RPC responses
        proc.stdout?.on("data", (data) => {
          this.handleStdout(data.toString());
        });

        // Handle stderr - server logs
        proc.stderr?.on("data", (data) => {
          this.handleStderr(data.toString());
        });

        // Handle process errors
        proc.on("error", (err) => {
          this.log("error", `Process error: ${err.message}`);
          this._connected = false;
          this._initialized = false;
          resolve(false);
        });

        // Handle process exit
        proc.on("exit", (code) => {
          this.log("info", `Process exited with code ${code}`);
          this._connected = false;
          this._initialized = false;
          this.cleanup();
        });

        // Wait for startup, then initialize
        setTimeout(async () => {
          const success = await this.initialize();
          if (success) {
            this._connected = true;
            this._initialized = true;
            this.notify(`MCP ready. ${this.tools.length} tools available.`, "success");
            this.log("info", `Connected! ${this.tools.length} tools loaded`);
            resolve(true);
          } else {
            this._connected = false;
            this._initialized = false;
            resolve(false);
          }
        }, 2000);

      } catch (err) {
        const error = err as Error;
        this.log("error", `Failed to start: ${error.message}`);
        resolve(false);
      }
    });
  }

  /**
   * Stop the MCP server
   */
  stop(): void {
    if (this.process) {
      this.log("info", "Stopping MCP server...");
      this.process.kill();
      this.process = null;
    }
    this._connected = false;
    this._initialized = false;
    this.cleanup();
  }

  /**
   * Restart the server
   */
  async restart(): Promise<boolean> {
    this.stop();
    await new Promise(r => setTimeout(r, 1000));
    return this.start();
  }

  // --------------------------------------------------------------------------
  // Cleanup
  // --------------------------------------------------------------------------

  private cleanup(): void {
    // Clear all pending requests with errors
    for (const [id, req] of this.pendingRequests) {
      clearTimeout(req.timeout);
      req.reject(new Error("Connection closed"));
    }
    this.pendingRequests.clear();
    this.tools = [];
    this.stdoutBuffer = "";
  }

  // --------------------------------------------------------------------------
  // Data Handling
  // --------------------------------------------------------------------------

  private handleStdout(data: string): void {
    this.stdoutBuffer += data;

    // Process complete lines (JSON-RPC uses \n as delimiter)
    while (this.stdoutBuffer.includes("\n")) {
      const newlineIndex = this.stdoutBuffer.indexOf("\n");
      const line = this.stdoutBuffer.slice(0, newlineIndex);
      this.stdoutBuffer = this.stdoutBuffer.slice(newlineIndex + 1);

      if (line.trim()) {
        try {
          const msg: MCPMessage = JSON.parse(line);
          this.handleMessage(msg);
        } catch {
          // Not JSON, ignore
        }
      }
    }
  }

  private handleStderr(data: string): void {
    const text = data.toString();
    const lines = text.split("\n");
    
    for (const line of lines) {
      if (!line.trim()) continue;
      
      // Check if it's JSON (error response)
      try {
        const msg = JSON.parse(line);
        this.handleMessage(msg);
        continue;
      } catch {
        // Not JSON, it's a log line
      }
      
      // Filter out ANSI codes and INFO messages
      const clean = line.replace(/\x1b\[\d+m/g, "").trim();
      if (clean && !clean.includes("INFO")) {
        this.log("debug", clean.slice(0, 100));
      }
    }
  }

  private handleMessage(msg: MCPMessage): void {
    // Handle tool list changes notifications
    if (msg.method === "notifications/tools/list_changed") {
      this.log("debug", "Tools list changed, refreshing...");
      this.listTools().catch(() => {});
      return;
    }

    // Handle responses to pending requests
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

  // --------------------------------------------------------------------------
  // JSON-RPC Protocol
  // --------------------------------------------------------------------------

  private async initialize(): Promise<boolean> {
    try {
      // Send initialize request
      const result = await this.sendRequest("initialize", {
        protocolVersion: this.config.protocolVersion,
        capabilities: {},
        clientInfo: {
          name: this.config.clientName,
          version: this.config.clientVersion,
        },
      }) as MCPServerCapabilities;

      this.log("debug", `Server protocol: ${result.protocolVersion}`);
      this.log("debug", `Server capabilities: ${JSON.stringify(result.capabilities).slice(0, 100)}`);

      // Send initialized notification
      this.sendNotification("initialized", {});

      // Wait a bit for server to be ready
      await new Promise(r => setTimeout(r, 500));

      // List available tools
      await this.listTools();

      return true;
    } catch (err) {
      const error = err as Error;
      this.log("error", `Initialize failed: ${error.message}`);
      return false;
    }
  }

  private async listTools(): Promise<void> {
    try {
      const result = await this.sendRequest("tools/list", {}) as MCPToolListResult;
      this.tools = result.tools || [];
      this.log("info", `Loaded ${this.tools.length} tools: ${this.tools.map(t => t.name).join(", ")}`);
    } catch (err) {
      this.log("error", `Failed to list tools: ${(err as Error).message}`);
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
          reject(new Error(`Request ${method} timed out after ${this.config.timeout}ms`));
        }
      }, this.config.timeout);

      this.pendingRequests.set(id, { resolve, reject, method, timeout });

      const message: MCPMessage = { jsonrpc: "2.0", id, method, params };
      const written = this.process.stdin.write(JSON.stringify(message) + "\n");

      if (!written) {
        // Handle backpressure
        this.process.stdin.once("drain", () => {
          this.log("debug", `Sent ${method} (id=${id})`);
        });
      } else {
        this.log("debug", `Sent ${method} (id=${id})`);
      }
    });
  }

  private sendNotification(method: string, params: Record<string, unknown>): void {
    if (!this.process?.stdin) return;
    const message: MCPMessage = { jsonrpc: "2.0", method, params };
    this.process.stdin.write(JSON.stringify(message) + "\n");
  }

  // --------------------------------------------------------------------------
  // Public Tool Methods
  // --------------------------------------------------------------------------

  /**
   * Call an MCP tool by name
   */
  async callTool(name: string, args: Record<string, unknown> = {}): Promise<MCPToolCallResult> {
    if (!this._connected || !this._initialized) {
      throw new Error("Not connected to MCP server");
    }

    this.log("debug", `Calling tool: ${name}`);

    const result = await this.sendRequest("tools/call", { name, arguments: args }) as MCPToolCallResult;
    return result;
  }

  /**
   * Get a tool by name
   */
  getTool(name: string): MCPTool | undefined {
    return this.tools.find(t => t.name === name);
  }

  /**
   * Check if a tool exists
   */
  hasTool(name: string): boolean {
    return this.tools.some(t => t.name === name);
  }
}

// ============================================================================
// Default Export
// ============================================================================

export default MCPClient;
