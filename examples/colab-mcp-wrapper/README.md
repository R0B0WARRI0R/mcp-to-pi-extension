# Google Colab MCP Integration Guide

Complete guide for using the Google Colab MCP wrapper with Pi.

## Prerequisites

```bash
# Install uv if not already installed
# https://github.com/astral-sh/uv

# Clone Google's Colab MCP
git clone https://github.com/googlecolab/colab-mcp.git D:/colab-mcp

# Install dependencies
cd D:/colab-mcp
uv sync
```

## Quick Start

```bash
# Load the extension in Pi
pi -e "D:/mcp-to-pi-extension/examples/colab-mcp-wrapper/index.ts"

# In Pi chat:
/colab-start    # Start and connect to Colab
/colab-status   # Check connection
```

## Commands

| Command | Description |
|---------|-------------|
| `/colab-start` | Start MCP server and connect to Colab |
| `/colab-stop` | Stop the MCP server |
| `/colab-status` | Show connection status and tools |

## Tools

### Before Connecting (1 tool)

| Tool | Description |
|------|-------------|
| `colab_connect` | Open browser connection to Colab |

### After Connecting (8 tools)

| Tool | Description | Parameters |
|------|-------------|------------|
| `open_colab_browser_connection` | Connect to Colab browser | (none) |
| `add_code_cell` | Add Python code cell | `cellIndex`, `language`, `code` |
| `add_text_cell` | Add text/markdown cell | `cellIndex`, `content` |
| `delete_cell` | Delete a cell | `cellId` |
| `get_cells` | List all cells | (none) |
| `move_cell` | Move cell to index | `cellId`, `newIndex` |
| `run_code_cell` | Execute a code cell | `cellId` |
| `update_cell` | Update cell content | `cellId`, `code`/`content` |

## Usage Examples

### Basic: Execute Python

```python
# Ask Pi:
"Execute this Python code in Colab: print('Hello from Pi!')"
```

This uses the `colab_execute` tool which:
1. Creates a new code cell
2. Executes it
3. Returns the output

### Advanced: Multi-Cell Notebook

```javascript
// For complex workflows, use these tools:

// 1. Create import cell
await colab_connect()
await add_code_cell(cellIndex=0, language="python", code="import numpy as np")

// 2. Add analysis cell  
await add_code_cell(cellIndex=1, language="python", code="data = np.random.randn(100)")

// 3. Execute
await run_code_cell(cellId="cell-id-from-step-1")
await run_code_cell(cellId="cell-id-from-step-2")
```

## Important Notes

### Parameter Names

| Tool | Parameter | Note |
|------|-----------|------|
| `add_code_cell` | `cellIndex` | Not `cell_index` |
| `add_code_cell` | `language` | `"python"` or `"r"` |
| `run_code_cell` | `cellId` | Not `cell_id` |
| `add_text_cell` | `content` | Markdown content |

### Output Format

Cell outputs come in `structuredContent.outputs`:

```javascript
{
  "content": [{"type": "text", "text": "..."}],
  "structuredContent": {
    "outputs": [
      {
        "output_type": "stream",
        "name": "stdout",
        "text": ["line1\n", "line2\n"]
      }
    ]
  },
  "isError": false
}
```

### Timeout Settings

- Default timeout: 30 seconds
- Cell execution: May need 45-60 seconds for long computations
- Colab's free tier has resource limits

## Troubleshooting

### "Not connected"

Run `/colab-start` first.

### "Invalid arguments"

Check parameter names match exactly:
- `cellIndex` not `cell_index`
- `cellId` not `cell_id`

### Timeout errors

Colab can be slow. For long-running code:
1. Use smaller data samples
2. Add progress prints
3. Increase timeout if needed

### Browser popup not appearing

1. Make sure Colab is open in your browser
2. Check popup blockers
3. The connection requires manual approval in Colab

## Demo Results

```
=== MULTI-CELL DEMO ===

[1/5] Running imports...
    NumPy: 2.0.2 | Math OK

[2/5] Running Fibonacci...
    Fib(15): [0, 1, 1, 2, 3, 5, 8, 13, 21, 34, 55, 89, 144, 233, 377]
    Golden ratio: 1.6180257510729614

[3/5] Running Pi approximation...
    Pi: 3.1414926535900434

[4/5] Running NumPy operations...
    Array: [ 1  2  3  4  5  6  7  8  9 10]
    Sum: 55 | Mean: 5.5

[5/5] Running summary...
    ========================================
      MULTI-CELL SUCCESS!
      5 cells executed
    ========================================
```
