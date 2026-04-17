/**
 * MCP to Pi Extension - Type Definitions
 */

import type { ChildProcess } from "node:child_process";

// ============================================================================
// MCP Protocol Types
// ============================================================================

export interface MCPMessage {
  jsonrpc: "2.0";
  id?: number;
  method?: string;
  params?: Record<string, unknown>;
  result?: unknown;
  error?: MCPError;
}

export interface MCPError {
  code: number;
  message: string;
  data?: unknown;
}

export interface MCPClientInfo {
  name: string;
  version: string;
}

export interface MCPCapabilities {
  experimental?: Record<string, unknown>;
  prompts?: { listChanged?: boolean };
  resources?: { subscribe?: boolean; listChanged?: boolean };
  tools?: { listChanged?: boolean };
  tasks?: { list?: unknown; cancel?: unknown };
}

export interface MCPTool {
  name: string;
  description?: string;
  inputSchema: MCPInputSchema;
  outputSchema?: Record<string, unknown>;
  annotations?: Record<string, unknown>;
}

export interface MCPInputSchema {
  type: "object";
  properties?: Record<string, MCPProperty>;
  required?: string[];
  additionalProperties?: boolean;
}

export interface MCPProperty {
  type: string;
  description?: string;
  default?: unknown;
  minimum?: number;
  maximum?: number;
  enum?: unknown[];
  items?: MCPProperty;
}

export interface MCPServerCapabilities {
  protocolVersion?: string;
  capabilities: MCPCapabilities;
}

export interface MCPToolListResult {
  tools: MCPTool[];
}

export interface MCPToolCallResult {
  content: Array<{ type: string; text?: string }>;
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
}

// ============================================================================
// Client Configuration
// ============================================================================

export interface MCPClientConfig {
  /** Command to run the MCP server */
  command: string;
  /** Arguments for the command */
  args: string[];
  /** Working directory for the server */
  cwd: string;
  /** MCP protocol version (default: 2024-11-05) */
  protocolVersion?: string;
  /** Client name for initialization */
  clientName?: string;
  /** Client version for initialization */
  clientVersion?: string;
  /** Request timeout in ms (default: 30000) */
  timeout?: number;
}

// ============================================================================
// Internal Types
// ============================================================================

export interface PendingRequest {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  method: string;
  timeout: ReturnType<typeof setTimeout>;
}

export interface MCPClientEvents {
  connected: () => void;
  disconnected: () => void;
  error: (error: Error) => void;
  toolCall: (name: string, args: Record<string, unknown>) => void;
}

// ============================================================================
// Pi Extension Types
// ============================================================================

export interface PiNotifier {
  (message: string, type: "info" | "success" | "warning" | "error"): void;
}

export interface MCPClientOptions {
  config: MCPClientConfig;
  onNotify?: PiNotifier;
  onLog?: (level: "debug" | "info" | "error", message: string) => void;
}
