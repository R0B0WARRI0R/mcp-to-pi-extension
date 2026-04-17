/**
 * MCP to Pi Extension - Pi Extension Framework
 * 
 * Provides utilities for creating Pi extensions from MCP servers.
 */

import type { ExtensionAPI } from "@mariozechner/pi-coding-agent";
import { Type } from "@sinclair/typebox";
import { MCPClient, type MCPClientConfig, type MCPTool, type MCPToolCallResult } from "./mcp-client.js";
import type { PiNotifier } from "./types.js";

// ============================================================================
// Utility Functions
// ============================================================================

/**
 * Convert an MCP input schema to TypeBox schema
 */
export function convertMCPSchemaToTypeBox(schema: Record<string, unknown> | undefined): ReturnType<typeof Type.Object> {
  if (!schema || !schema.properties) {
    return Type.Object({});
  }

  const properties: Record<string, unknown> = {};
  const required: string[] = (schema.required as string[]) || [];

  const props = schema.properties as Record<string, Record<string, unknown>>;

  for (const [key, value] of Object.entries(props)) {
    // Map JSON Schema types to TypeBox types
    switch (value.type) {
      case "string":
        properties[key] = Type.String({ 
          description: value.description as string,
          default: value.default,
        });
        break;
      case "number":
      case "integer":
        properties[key] = Type.Number({
          description: value.description as string,
          default: value.default as number,
          minimum: value.minimum as number,
          maximum: value.maximum as number,
        });
        break;
      case "boolean":
        properties[key] = Type.Boolean({
          description: value.description as string,
          default: value.default as boolean,
        });
        break;
      case "array":
        if (value.items) {
          const itemType = (value.items as Record<string, unknown>).type;
          if (itemType === "string") {
            properties[key] = Type.Array(Type.String());
          } else if (itemType === "number") {
            properties[key] = Type.Array(Type.Number());
          } else {
            properties[key] = Type.Array(Type.String());
          }
        } else {
          properties[key] = Type.Array(Type.String());
        }
        break;
      default:
        properties[key] = Type.String({ description: value.description as string });
    }
  }

  return Type.Object(properties);
}

/**
 * Format an MCP tool result for Pi tool response
 */
export function formatToolResult(result: MCPToolCallResult | null): {
  content: Array<{ type: string; text: string }>;
  isError: boolean;
} {
  if (!result) {
    return { content: [{ type: "text", text: "(no result)" }], isError: false };
  }

  if (result.isError) {
    const text = result.content?.[0]?.text || "Unknown error";
    return { content: [{ type: "text", text }], isError: true };
  }

  // Handle structured content (common in Colab MCP)
  if (result.structuredContent) {
    const sc = result.structuredContent;
    
    // Cell outputs (Colab MCP format)
    if (Array.isArray(sc.outputs)) {
      const outputs = sc.outputs as Array<{ text?: string[]; error?: string[] }>;
      let text = "";
      for (const out of outputs) {
        if (out.text) text += out.text.join("");
        if (out.error) text += "ERROR: " + out.error.join("");
      }
      return { content: [{ type: "text", text: text || "(no output)" }], isError: false };
    }
    
    // Cell ID response (add_code_cell)
    if (sc.newCellId) {
      return { content: [{ type: "text", text: `Cell created: ${sc.newCellId}` }], isError: false };
    }

    // Generic structured content
    return { content: [{ type: "text", text: JSON.stringify(sc, null, 2) }], isError: false };
  }

  // Handle content array
  if (result.content && result.content.length > 0) {
    const text = result.content.map(c => c.text || "").join("\n");
    return { content: [{ type: "text", text }], isError: false };
  }

  return { content: [{ type: "text", text: "(empty result)" }], isError: false };
}

/**
 * Create a Pi extension from an MCP client
 */
export function createMCPExtension(
  pi: ExtensionAPI,
  config: MCPClientConfig,
  options?: {
    notifier?: PiNotifier;
    onToolsRegistered?: (tools: MCPTool[]) => void;
  }
): MCPClient {
  
  const client = new MCPClient({
    config,
    onNotify: options?.notifier ?? ((msg, type) => {
      pi.sendMessage({
        type: "ui_notification",
        message: msg,
        notifyType: type as "info" | "success" | "warning" | "error",
      });
    }),
  });

  // --------------------------------------------------------------------------
  // Register Tools
  // --------------------------------------------------------------------------

  /**
   * Register a single tool from the MCP server
   */
  function registerTool(tool: MCPTool): void {
    const schema = convertMCPSchemaToTypeBox(tool.inputSchema);
    
    pi.registerTool({
      name: tool.name,
      label: formatLabel(tool.name),
      description: tool.description || `MCP tool: ${tool.name}`,
      parameters: schema,
      async execute(toolCallId, params, signal, onUpdate) {
        onUpdate?.({ content: [{ type: "text", text: `Executing ${tool.name}...` }] });
        
        if (!client.connected) {
          return {
            content: [{ type: "text", text: "MCP server not connected. Run /mcp-start first." }],
            isError: true,
          };
        }

        try {
          const result = await client.callTool(tool.name, params);
          return formatToolResult(result);
        } catch (err) {
          const error = err as Error;
          return { content: [{ type: "text", text: `Error: ${error.message}` }], isError: true };
        }
      },
    });
  }

  /**
   * Register all available tools from the MCP server
   */
  function registerAllTools(): void {
    const tools = client.availableTools;
    for (const tool of tools) {
      registerTool(tool);
    }
    options?.onToolsRegistered?.(tools);
  }

  // --------------------------------------------------------------------------
  // Register Commands
  // --------------------------------------------------------------------------

  pi.registerCommand("mcp-start", {
    description: "Start MCP server and connect",
    async handler() {
      if (client.connected) {
        pi.sendMessage({ type: "ui_notification", message: "Already connected", notifyType: "info" });
        return;
      }
      await client.start();
      // Register tools after connection
      if (client.connected) {
        registerAllTools();
      }
    },
  });

  pi.registerCommand("mcp-stop", {
    description: "Stop MCP server",
    async handler() {
      client.stop();
      pi.sendMessage({ type: "ui_notification", message: "MCP server stopped", notifyType: "info" });
    },
  });

  pi.registerCommand("mcp-status", {
    description: "Show MCP connection status",
    async handler() {
      if (client.connected) {
        const tools = client.availableTools;
        pi.sendMessage({
          type: "ui_notification",
          message: `Connected. ${tools.length} tools: ${tools.map(t => t.name).join(", ")}`,
          notifyType: "success",
        });
      } else {
        pi.sendMessage({
          type: "ui_notification",
          message: "Not connected. Run /mcp-start first.",
          notifyType: "warning",
        });
      }
    },
  });

  pi.registerCommand("mcp-tools", {
    description: "List available MCP tools",
    async handler() {
      if (!client.connected) {
        pi.sendMessage({ type: "ui_notification", message: "Not connected", notifyType: "warning" });
        return;
      }
      const tools = client.availableTools;
      const list = tools.map(t => `  - ${t.name}: ${t.description || ""}`).join("\n");
      pi.sendMessage({
        type: "ui_notification",
        message: `${tools.length} tools available:\n${list}`,
        notifyType: "info",
      });
    },
  });

  // --------------------------------------------------------------------------
  // Session Events
  // --------------------------------------------------------------------------

  pi.on("session_start", async () => {
    pi.sendMessage({
      type: "ui_notification",
      message: "MCP wrapper loaded. Run /mcp-start to connect.",
      notifyType: "info",
    });
  });

  pi.on("session_shutdown", async () => {
    client.stop();
  });

  return client;
}

// ============================================================================
// Helper Functions
// ============================================================================

function formatLabel(name: string): string {
  // Convert snake_case to Title Case
  return name
    .split("_")
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

// ============================================================================
// Exports
// ============================================================================

export { MCPClient, type MCPClientConfig, type MCPTool, type MCPToolCallResult } from "./mcp-client.js";
export { type PiNotifier } from "./types.js";
