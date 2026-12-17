# Debate Arena — standalone

Run a structured debate in your browser. The local server discovers models,
streams each turn and saves transcripts in the same format as the
[Copilot CLI extension](../.github/extensions/debates/).

![Example setup with two debaters and a Foundry judge.](../docs/debate-arena-standalone.png)

## Requirements

- [Node.js](https://nodejs.org) 18 or newer.
- At least one [configured provider](../README.md#connect-a-provider). A local
  Ollama model, an Anthropic CLI profile or an Azure CLI session can each work
  without setting a key in the shell.

## Run it

From this directory:

```bash
npm ci
npm start
```

The server prints its URL (default <http://127.0.0.1:4757>) and tries to open
your browser automatically. Then:

1. Enter a **resolution** or use **Suggest a topic**.
2. Choose **Pro**, **Con**, and **Judge** models. Search by provider or model
   name in each picker. Select the model count in the header to check providers
   or **Reload models**.
3. Choose the number of **rebuttal rounds** (1–3) and click **Start debate**.

The transcript follows each speaker as they write. Scroll back to read earlier
arguments, use the phase controls to skip between sections, or select **Jump to latest**
to follow the live debate again. **Stop debate** cancels the current run.

## Save a transcript

![Sample verdict and transcript export controls.](../docs/debate-arena-verdict.png)

After the verdict, select **Save** in the toolbar to jump to the file name and
destination. Edit the suggested name if you like, then select **Save transcript**
or press **⌘S** on Mac or **Ctrl+S** on Windows and Linux. The server writes a
Markdown file in the displayed `debates/` folder. If the name already exists,
it adds a number such as ` (2)` to keep both files. **Copy path** copies the
full path of the saved file.

**Download** uses your browser’s download settings. **Copy Markdown** puts the
same file contents on your clipboard. Both work even if the server disconnects
after you receive the verdict.

**New debate** returns to setup with your selections intact. You can go back to
the transcript until you start another debate or reload the page.

## Configuration

All optional, via environment variables:

| Variable | Default | Purpose |
| --- | --- | --- |
| `OLLAMA_HOST` | `http://127.0.0.1:11434` | Ollama base URL. Point it at a remote/LAN server to use that instead — your topic and transcript are then sent there. |
| `ANTHROPIC_API_KEY` | _(unset)_ | Enables Anthropic model discovery and generation. Not needed if you have signed in with `ant auth login`; the SDK reads that profile automatically. |
| `ANTHROPIC_BASE_URL` | Anthropic default | Optional Anthropic-compatible endpoint override. |
| `MISTRAL_API_KEY` | _(unset)_ | Enables Mistral model discovery and generation. |
| `MISTRAL_BASE_URL` | Mistral default | Optional Mistral endpoint override. |
| `OPENAI_API_KEY` | _(unset)_ | Enables OpenAI model discovery and generation. |
| `OPENAI_BASE_URL` | OpenAI default | Optional OpenAI endpoint override. |
| `AZURE_INFERENCE_CREDENTIAL` | _(unset)_ | Optional API key for an explicit Foundry endpoint. |
| `AZURE_FOUNDRY_ENDPOINT` | _(unset)_ | Pins a resource and overrides automatic discovery. |
| `AZURE_FOUNDRY_RESOURCE_ID` | _(unset)_ | Restricts discovery to a single ARM resource ID. |
| `AZURE_FOUNDRY_AUTO_DISCOVER` | `true` | Set to `false` to disable Azure CLI discovery. |
| `AZURE_FOUNDRY_SUBSCRIPTION_ID` | Active CLI subscription | Restricts discovery to this subscription ID. Also accepts `AZURE_SUBSCRIPTION_ID`. |
| `AZURE_FOUNDRY_DEPLOYMENTS` | _(unset)_ | Comma-separated deployment allowlist for key-only or restricted environments. |
| `GEMINI_API_KEY` / `GOOGLE_API_KEY` | _(unset)_ | Enables Gemini through the Gemini Developer API. |
| `GOOGLE_CLOUD_PROJECT` | _(unset)_ | Enables Gemini through Vertex AI using Application Default Credentials. |
| `GOOGLE_CLOUD_LOCATION` | `global` | Vertex AI location. |
| `GOOGLE_GENAI_USE_VERTEXAI` | _(unset)_ | Force Vertex AI even when an API key is also present. |
| `DEBATE_MAX_TOKENS` | `4096` | Maximum output tokens per turn, bounded from 256–16,384. |
| `DEBATE_PORT` | `4757` | Preferred port. If it's taken, the server steps forward to the next free one. |
| `DEBATE_SAVE_DIR` | current directory | Where the `debates/` folder is created. |
| `NO_OPEN` | _(unset)_ | Set to anything to skip auto-opening the browser. |

Keep credentials out of source files. To change the port for one run, use
`DEBATE_PORT=8080 npm start`.

## Microsoft Foundry setup

Run `az login`, then start the app or choose **Reload models** from the model
count in the header. The server runs `az cognitiveservices account list` for
the active subscription and reads deployments through Azure Resource Manager.
It uses your Azure CLI identity for both discovery and inference. You need
permission to read resources and deployments, and permission to invoke the
models you choose.

Search by resource or deployment name. Automatic selections use
`foundry:resource/deployment` so two resources can have the same deployment
name. To change subscriptions, run `az account set --subscription <id>`
and reload the models. You can also pin a subscription when launching the app.

With an explicit endpoint, the server skips CLI discovery and uses
`DefaultAzureCredential` or your inference key. `AZURE_OPENAI_ENDPOINT` and
`AZURE_INFERENCE_ENDPOINT` are endpoint aliases. `AZURE_OPENAI_API_KEY` is a
key alias. The server only uses an inference key with an explicit endpoint.

If your identity can invoke models but cannot list deployments, provide both
an endpoint and a comma-separated list of deployment names to skip discovery.

```bash
AZURE_FOUNDRY_ENDPOINT=https://my-resource.openai.azure.com \
AZURE_FOUNDRY_DEPLOYMENTS=gpt-5.4-mini,my-other-deployment npm start
```

## Google Gemini setup

The simplest option is the Gemini Developer API:

1. Open [Google AI Studio API keys](https://aistudio.google.com/apikey).
2. Create or select a project and create a key.
3. Set `GEMINI_API_KEY` in the server environment and launch Debate Arena.

```bash
npm start
```

For a Google Workspace or Google Cloud project, use Vertex AI instead:

1. Select or create a Google Cloud project and enable billing for it.
2. Enable the Vertex AI API:

   ```bash
   gcloud services enable aiplatform.googleapis.com --project=YOUR_PROJECT_ID
   ```

3. Create local Application Default Credentials:

   ```bash
   gcloud auth application-default login
   ```

4. Launch with the project:

   ```bash
   GOOGLE_CLOUD_PROJECT=YOUR_PROJECT_ID \
   GOOGLE_CLOUD_LOCATION=global \
   npm start
   ```

Your Workspace login can be used if that identity has permission and the project
administrator has not restricted API access. A Google account or Workspace
membership alone is not an API credential; the app needs either an AI Studio key
or successful Vertex AI ADC. Debate Arena keeps the model list filtered to
Gemini models that support text generation.

## How it works

- `server.mjs` — a Node HTTP server. It serves the UI from
  `public/`, exposes the debate engine over two endpoints, and talks to Ollama
  or a configured hosted provider server-side (so there are no CORS hoops):
  - `POST /api/rpc` — request/reply calls (`listModels`, `startDebate`,
    `stopDebate`, `saveDebate`, `copyDebate`). This is the page's
    `window.copilot.<method>(...)` shim on the wire.
  - `GET /api/events` — a Server-Sent Events stream the server pushes turn-by-turn
    updates over, dispatched in the page to `window.debateUI.<fn>(...)`.
- `public/` — the browser UI (vanilla HTML/CSS/JS). The server delivers the
  [portraits](../docs/standalone-artwork.md) and fonts locally. The SIL Open Font
  Licenses for Fraunces and Atkinson Hyperlegible Next are in `public/fonts/`.

The selected providers receive the resolution and previous speeches. For a
private local debate, use a local Ollama server for all three roles.

## Saved file format

Identical to the extension: Markdown with a YAML front-matter block (topic,
models, winner, duration, …) followed by the full transcript and the judge's
decision. See the [extension README](../.github/extensions/debates/README.md#saved-file-format).
