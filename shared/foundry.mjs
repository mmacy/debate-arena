import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);

// Check again on Reload models so signing in after launch works. Let az manage
// its own credentials and subscriptions. Never read the CLI's token cache.
export function hasAzureProfile(env) {
    const home = env.HOME || env.USERPROFILE;
    const dir = env.AZURE_CONFIG_DIR || (home && path.join(home, ".azure"));
    return Boolean(dir && existsSync(path.join(dir, "azureProfile.json")));
}

export async function listAzureAccounts(subscriptionId) {
    const args = ["cognitiveservices", "account", "list", "--only-show-errors", "--output", "json"];
    if (subscriptionId) {
        // az is a .cmd launcher on Windows. Only pass fixed arguments and a subscription ID.
        if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(subscriptionId)) {
            throw new Error("Use a subscription ID for AZURE_FOUNDRY_SUBSCRIPTION_ID.");
        }
        args.push("--subscription", subscriptionId);
    }
    try {
        const { stdout } = await run("az", args, {
            shell: process.platform === "win32",
            windowsHide: true,
            timeout: 12000,
            maxBuffer: 8 * 1024 * 1024,
        });
        return JSON.parse(stdout);
    } catch (error) {
        if (error.code === "ENOENT") throw new Error("Install Azure CLI and run az login.");
        if (error.killed) throw new Error("Azure CLI timed out. Retry with Reload models.");
        throw new Error("Could not list resources. Check az login and the active Azure subscription.");
    }
}

// An AIServices account's default endpoint can be a generic Cognitive Services
// URL. Prefer the advertised inference host, then the resource's custom domain.
function inferenceEndpoint(account) {
    const { endpoint, endpoints, customSubDomainName } = account.properties;
    const urls = [endpoints?.["AI Foundry API"], endpoints?.["Azure AI Model Inference API"], endpoint];
    for (const value of urls) {
        if (!value) continue;
        let url;
        try { url = new URL(value); } catch { continue; }
        if (url.protocol === "https:" && !url.port &&
            /^[a-z0-9-]+\.(?:services\.ai|openai)\.azure\.com$/.test(url.hostname)) {
            return url.origin;
        }
    }
    if (!/^[a-z0-9-]+$/i.test(customSubDomainName || "")) return null;
    const suffix = account.kind === "OpenAI" ? "openai" : "services.ai";
    return `https://${customSubDomainName}.${suffix}.azure.com`;
}

function supportsChat(deployment) {
    const capabilities = deployment.properties?.capabilities;
    if (capabilities && Object.keys(capabilities).length) {
        return String(capabilities.chatCompletion).toLowerCase() === "true";
    }
    // Older deployments sometimes omit capabilities. Exclude known non-chat families.
    const model = deployment.properties?.model?.name || deployment.name;
    return !/(?:embedding|whisper|tts|realtime|audio|image|dall-e|moderation|transcri|rerank|sora)/i.test(model);
}

export async function discoverFoundry({ accounts, resourceId, allowlist, listDeployments, warnings }) {
    const resources = accounts.filter(({ kind, name, id, properties }) =>
        ["AIServices", "OpenAI"].includes(kind) && name && id && properties &&
        (!resourceId || id.toLowerCase() === resourceId.toLowerCase()) &&
        (!properties.provisioningState || properties.provisioningState === "Succeeded")
    );
    if (!resources.length) {
        throw new Error("No Foundry resources found. Check the subscription with az account show.");
    }

    const results = await Promise.allSettled(resources.map(async account => {
        const endpoint = inferenceEndpoint(account);
        if (!endpoint) throw new Error("Missing inference endpoint.");
        const deployments = await listDeployments(account.id);
        return deployments.filter(({ id, metadata }) =>
            (!allowlist.length || allowlist.includes(id)) && supportsChat(metadata)
        ).map(({ id }) => ({
            id: `${account.name}/${id}`,
            metadata: { endpoint, deployment: id },
        }));
    }));

    const failed = results.filter(result => result.status === "rejected").length;
    if (failed) {
        warnings.push(`Microsoft Foundry: could not read deployments on ${failed} of ${resources.length} resources. Check Azure access or configure an explicit endpoint and deployment list.`);
    }
    return results.flatMap(result => result.status === "fulfilled" ? result.value : []);
}
