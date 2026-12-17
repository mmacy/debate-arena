import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

import { createProviderRuntime } from "./providers.mjs";

function account(name, kind = "AIServices") {
    return {
        id: `/subscriptions/sub/resourceGroups/group/providers/Microsoft.CognitiveServices/accounts/${name}`,
        name,
        kind,
        properties: {
            endpoint: `https://${name}.cognitiveservices.azure.com/`,
            customSubDomainName: name,
            provisioningState: "Succeeded",
        },
    };
}

function fixture(t, options = {}) {
    const dir = mkdtempSync(path.join(tmpdir(), "arena-azure-"));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const login = () => writeFileSync(path.join(dir, "azureProfile.json"), "{}");
    const calls = [];
    const requests = [];
    const east = account("east");
    east.properties.endpoints = { "AI Foundry API": "https://custom.services.ai.azure.com/api" };
    const west = account("west", "OpenAI");
    class AzureCliCredential {
        async getToken(scope) {
            assert.equal(scope, "https://management.azure.com/.default");
            return { token: "test-management-token" };
        }
    }
    class OpenAI {
        constructor({ baseURL, apiKey }) {
            this.chat = { completions: { create: async function* ({ model }) {
                calls.push({ baseURL, model, apiKey });
                yield { choices: [{ delta: { content: "ok" } }] };
            } } };
        }
    }

    const runtime = createProviderRuntime({
        AzureCliCredential,
        OpenAI,
        getBearerTokenProvider(credential, scope) {
            assert.ok(credential instanceof AzureCliCredential);
            assert.equal(scope, "https://ai.azure.com/.default");
            return "cli-inference";
        },
        listAccounts: async () => [east, west, account("speech", "SpeechServices")],
        fetchImpl: async (url, init) => {
            if (url.endsWith("/api/tags")) return Response.json({ models: [{ name: "local" }] });
            requests.push(url);
            assert.equal(init.headers.Authorization, "Bearer test-management-token");
            assert.equal(new URL(url).origin, "https://management.azure.com");
            if (options.denyWest && url.includes("accounts/west/")) return new Response("", { status: 403 });
            return Response.json({ value: [
                { name: "chat", properties: { capabilities: { chatCompletion: "true" } } },
                { name: "failed", properties: { provisioningState: "Failed" } },
                { name: "vector", properties: { capabilities: { embeddings: "true" } } },
                { name: "disabled", properties: { capabilities: { chatCompletion: false } } },
                { name: "audio", properties: { model: { name: "whisper" } } },
            ] });
        },
        ...options,
        env: { AZURE_CONFIG_DIR: dir, ...options.env },
    });
    const run = model => runtime.streamChat({ model, messages: [], onDelta() {} });
    return { login, runtime, requests, calls, run };
}

test("Reload models detects az login and routes matching deployment names to their own resources", async t => {
    const { login, runtime, requests, calls, run } = fixture(t, {
        env: { AZURE_INFERENCE_CREDENTIAL: "key-without-an-endpoint" },
    });
    assert.deepEqual((await runtime.listModels()).configuredProviders, ["ollama"]);
    login();
    const result = await runtime.listModels();
    assert.deepEqual(result.warnings, []);
    assert.deepEqual(result.models.map(m => m.ref), ["ollama:local", "foundry:east/chat", "foundry:west/chat"]);
    assert.equal(requests.length, 2);
    for (const ref of ["foundry:east/chat", "foundry:west/chat"]) assert.equal(await run(ref), "ok");
    assert.deepEqual(calls, [
        { baseURL: "https://custom.services.ai.azure.com/openai/v1/", model: "chat", apiKey: "cli-inference" },
        { baseURL: "https://west.openai.azure.com/openai/v1/", model: "chat", apiKey: "cli-inference" },
    ]);
    await assert.rejects(run("foundry:unknown/chat"), /Deployment unavailable/);
});

test("unauthorized resources do not hide accessible deployments or other providers", async t => {
    const { login, runtime } = fixture(t, { denyWest: true });
    login();
    const result = await runtime.listModels();
    assert.deepEqual(result.models.map(m => m.ref), ["ollama:local", "foundry:east/chat"]);
    assert.match(result.warnings[0], /1 of 2 resources/);
});

test("discovery respects resource and deployment filters and drops stale routes on reload", async t => {
    let accounts = [account("one"), account("two")];
    const { login, runtime, requests, run } = fixture(t, {
        env: { AZURE_FOUNDRY_RESOURCE_ID: account("one").id, AZURE_FOUNDRY_DEPLOYMENTS: "chat,other" },
        listAccounts: async () => accounts,
    });
    login();
    assert.equal((await runtime.listModels()).models[1].ref, "foundry:one/chat");
    assert.equal(requests.length, 1);
    accounts = [];
    const result = await runtime.listModels();
    assert.match(result.warnings[0], /No Foundry resources/);
    await assert.rejects(run("foundry:one/chat"), /Deployment unavailable/);
});

test("explicit endpoints and opt-out skip Azure CLI discovery even with an existing profile", async t => {
    let probes = 0;
    const listAccounts = async () => { probes++; return []; };
    const explicit = fixture(t, { listAccounts, env: {
        AZURE_FOUNDRY_ENDPOINT: "https://manual.openai.azure.com",
        AZURE_FOUNDRY_DEPLOYMENTS: "custom",
        AZURE_INFERENCE_CREDENTIAL: "explicit-key",
    } });
    explicit.login();
    assert.equal((await explicit.runtime.listModels()).models[1].ref, "foundry:custom");
    await explicit.run("foundry:custom");
    assert.equal(explicit.calls[0].apiKey, "explicit-key");
    const disabled = fixture(t, { listAccounts, env: { AZURE_FOUNDRY_AUTO_DISCOVER: "false" } });
    disabled.login();
    assert.deepEqual((await disabled.runtime.listModels()).configuredProviders, ["ollama"]);
    assert.equal(probes, 0);
});
