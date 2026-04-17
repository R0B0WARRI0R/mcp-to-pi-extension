# MCP to Pi Extension - API Reference

## MCPClient

Core class for communicating with MCP servers over stdio.

### Constructor

```typescript
import { MCPClient } from "mcp-to-pi-extension";

const client = new MCPClient({
  config: {
    command: "uv",
    args: ["run", "colab-mcp"],
    cwd: "D:/colab-mcp",
    protocolVersion: "2024-11-05",
    clientName: "pi-client",
    clientVersion: "1.0.0",
    timeout: 30000,
  },
  onNotify: (msg, type) => console.log(type, msg),
  onLog: (level, msg) => console.log(level, msg),
});
```

### Configuration

| Property | Type | Default | Description |
|----------|------|---------|-------------|
| `command` | `string` | (required) | Command to run MCP server |
| `args` | `string[]` | (required) | Arguments for command |
| `cwd` | `string` | (required) | Working directory |
| `protocolVersion` | `string` | `"2024-11-05"` | MCP protocol version |
| `clientName` | `string` | `"pi-mcp-client"` | Client identifier |
| `clientVersion` | `string` | `"1.0.0"` | Client version |
| `timeout` | `number` | `30000` | Request timeout in ms |

### Properties

| Property | Type | Readonly | Description |
|----------|------|----------|-------------|
| `connected` | `boolean` | Yes | Whether client is connected |
| `initialized` | `boolean` | Yes | Whether initialization completed |
| `availableTools` | `MCPTool[]` | Yes | List of available tools |

### Methods

#### `start(): Promise<boolean>`

Start the MCP server and establish connection.

```typescript
const success = await client.start();
if (success) {
  console.log("Connected!");
}
```

#### `stop(): void`

Stop the MCP server and clean up.

```typescript
client.stop();
```

#### `restart(): Promise<boolean>`

Restart the server.

```typescript
await client.restart();
```

#### `callTool(name: string, args: Record<string, unknown>): Promise<MCPToolCallResult>`

Call an MCP tool.

```typescript
const result = await client.callTool("my_tool", { arg1: "value" });
console.log(result.content);
```

#### `getTool(name: string): MCPTool | undefined`

Get a tool by name.

```typescript
const tool = client.getTool("my_tool");
console.log(tool?.description);
```

#### `hasTool(name: string): boolean`

Check if a tool exists.

```typescript
if (client.hasTool("my_tool")) {
  // Use tool
}
```

## createMCPExtension

Factory function to create a Pi extension from an MCP client.

```typescript
import { createMCPExtension } from "mcp-to-pi-extension";

const client = createMCPExtension(pi, {
  command: "uv",
  args: ["run", "colab-mcp"],
  cwd: "D:/colab-mcp",
});
```

This automatically registers:
- `/mcp-start` command
- `/mcp-stop` command
- `/mcp-status` command
- `/mcp-tools` command

## Utility Functions

### convertMCPSchemaToTypeBox

Convert MCP JSON Schema to TypeBox schema for Pi tools.

```typescript
import { convertMCPSchemaToTypeBox } from "mcp-to-pi-extension";

const schema = convertMCPSchemaToTypeBox({
  type: "object",
  properties: {
    code: { type: "string", description: "Python code" },
    index: { type: "number" },
  },
  required: ["code"],
});
```

### formatToolResult

Format MCP tool result for Pi tool response.

```typescript
import { formatToolResult } from "mcp-to-pi-extension";

const result = await client.callTool("run_code", { cellId: "abc" });
const formatted = formatToolResult(result);
console.log(formatted.content); // Pi-compatible format
```

## Types

### MCPClientConfig

```typescript
interface MCPClientConfig {
  command: string;
  args: string[];
  cwd: string;
  protocolVersion?: string;
  clientName?: string;
  clientVersion?: string;
  timeout?: number;
}
```

### MCPTool

```typescript
interface MCPTool {
  name: string;
  description?: string;
  inputSchema: {
    type: "object";
    properties?: Record<string, MCPToolProperty>;
    required?: string[];
  };
  outputSchema?: Record<string, unknown>;
}

interface MCPToolProperty {
  type: string;
  description?: string;
  default?: unknown;
  minimum?: number;
  maximum?: number;
  enum?: unknown[];
}
```

### MCPToolCallResult

```typescript
interface MCPToolCallResult {
  content: Array<{ type: string; text?: string }>;
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
}
```
