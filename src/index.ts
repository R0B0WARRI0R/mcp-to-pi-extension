/**
 * MCP to Pi Extension
 * 
 * Convert MCP servers into Pi Coding Agent extensions.
 */

// Core MCP client
export { MCPClient, default as MCPClientDefault } from "./mcp-client.js";

// Extension framework
export {
  createMCPExtension,
  convertMCPSchemaToTypeBox,
  formatToolResult,
} from "./extension.js";

// Types
export type {
  MCPClientConfig,
  MCPClientOptions,
  MCPMessage,
  MCPTool,
  MCPToolCallResult,
  MCPServerCapabilities,
  PiNotifier,
} from "./types.js";
