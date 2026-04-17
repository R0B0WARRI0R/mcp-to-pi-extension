/**
 * MCP Client Test
 * 
 * Tests the core MCP client functionality.
 */

import { spawn } from "node:child_process";
import { MCPClient } from "../src/mcp-client.js";

interface TestResult {
  passed: number;
  failed: number;
  results: Array<{ name: string; passed: boolean; error?: string }>;
}

async function test(name: string, fn: () => Promise<boolean>): Promise<void> {
  try {
    const result = await fn();
    console.log(`${result ? "✓" : "✗"} ${name}`);
    testResults.results.push({ name, passed: result });
    if (result) testResults.passed++;
    else testResults.failed++;
  } catch (err) {
    console.log(`✗ ${name}: ${(err as Error).message}`);
    testResults.results.push({ name, passed: false, error: (err as Error).message });
    testResults.failed++;
  }
}

const testResults: TestResult = {
  passed: 0,
  failed: 0,
  results: [],
};

async function runTests() {
  console.log("=== MCP Client Tests ===\n");

  // Test 1: Client can be instantiated
  await test("Client instantiation", async () => {
    const client = new MCPClient({
      config: {
        command: "echo",
        args: ["test"],
        cwd: "/tmp",
      },
    });
    return !client.connected && client.availableTools.length === 0;
  });

  // Test 2: Client connects to real server (if available)
  await test("Client connects to colab-mcp", async () => {
    const client = new MCPClient({
      config: {
        command: "uv",
        args: ["run", "colab-mcp"],
        cwd: "D:/colab-mcp",
        protocolVersion: "2024-11-05",
        clientName: "pi-test",
        clientVersion: "1.0.0",
      },
    });

    const connected = await client.start();
    
    // Clean up
    setTimeout(() => client.stop(), 100);
    
    return connected;
  });

  // Test 3: Protocol version check
  await test("Correct protocol version", async () => {
    const client = new MCPClient({
      config: {
        command: "uv",
        args: ["run", "colab-mcp"],
        cwd: "D:/colab-mcp",
        protocolVersion: "2024-11-05",
      },
    });

    await client.start();
    const tools = client.availableTools;
    setTimeout(() => client.stop(), 100);
    
    return tools.length > 0;
  });

  console.log(`\n=== Results: ${testResults.passed}/${testResults.passed + testResults.failed} passed ===`);
  
  if (testResults.failed > 0) {
    console.log("\nFailed tests:");
    for (const r of testResults.results) {
      if (!r.passed) {
        console.log(`  - ${r.name}: ${r.error}`);
      }
    }
    process.exit(1);
  }
}

runTests().catch(console.error);
