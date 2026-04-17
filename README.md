# MCP to Pi Extension

Convert any MCP (Model Context Protocol) server into a Pi Coding Agent extension.

## Overview

This project provides a framework for wrapping MCP servers as Pi extensions, enabling Pi to interact with external services through the MCP protocol.

## Quick Start

### 1. Install an MCP Server

```bash
# Example: Google Colab MCP
git clone https://github.com/googlecolab/colab-mcp.git
cd colab-mcp
uv sync
```

### 2. Load the Extension

```bash
pi -e "path/to/examples/colab-mcp-wrapper/index.ts"
```

### 3. Use Commands

```
/colab-start    # Start MCP server and connect
/colab-status   # Check connection status
/colab-stop     # Stop MCP server
```

## Project Structure

```
mcp-to-pi-extension/
├── src/
│   ├── mcp-client.ts    # Core MCP client class
│   ├── extension.ts     # Pi extension entry point
│   └── types.ts        # TypeScript type definitions
├── examples/
│   └── colab-mcp-wrapper/
│       └── index.ts    # Google Colab MCP example
├── tests/
│   └── mcp-client.test.ts
├── docs/
│   └── API.md
├── package.json
├── tsconfig.json
└── README.md
```

## Creating Your Own Wrapper

### 1. Copy the Template

```typescript
import { MCPClient } from 'mcp-to-pi-extension';

const client = new MCPClient({
  command: 'your-mcp-server',
  args: ['--arg1', 'value'],
  cwd: '/path/to/server'
});

export default function (pi) {
  client.setNotifier((msg, type) => {
    pi.sendMessage({ type: 'ui_notification', message: msg, notifyType: type });
  });

  pi.registerCommand('my-start', {
    handler: async () => { await client.start(); }
  });
  
  // Register tools...
}
```

### 2. Configure MCP Settings

```typescript
const client = new MCPClient({
  command: 'uv',
  args: ['run', 'your-mcp-server'],
  cwd: '/path/to/mcp/server',
  protocolVersion: '2024-11-05',
  clientName: 'pi-wrapper',
  clientVersion: '1.0.0'
});
```

## MCP Protocol Basics

MCP uses JSON-RPC 2.0 over stdio:

```javascript
// Request
{ "jsonrpc": "2.0", "id": 1, "method": "tools/list", "params": {} }

// Response
{ "jsonrpc": "2.0", "id": 1, "result": { "tools": [...] } }

// Error
{ "jsonrpc": "2.0", "id": 1, "error": { "code": -32602, "message": "..." } }
```

## Available Examples

### Google Colab MCP

Control Google Colab notebooks from Pi:
- Create and run code cells
- Execute Python on Google's servers
- Manage notebook content

See [examples/colab-mcp-wrapper/](examples/colab-mcp-wrapper/) for details.

## Requirements

- Node.js 18+
- Pi Coding Agent
- uv (for Python-based MCP servers)
- TypeScript 5+

## Installation

```bash
# Clone the repository
git clone https://github.com/YOUR_USER/mcp-to-pi-extension.git
cd mcp-to-pi-extension

# Install dependencies
npm install
```

## Testing

```bash
npm test
```

## License

MIT
