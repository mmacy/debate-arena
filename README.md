# Debate Arena

Give two language models a resolution and watch them argue opposite sides.
A third model reads the debate, picks a winner or declares a draw, and
explains which arguments mattered.

![Standalone setup for a debate on free public transit, with two rebuttal rounds and a Microsoft Foundry judge.](docs/debate-arena-standalone.png)

Run Debate Arena as a [local web app](standalone/README.md) or a
[GitHub Copilot CLI extension](.github/extensions/debates/README.md).
Both use the same providers and Markdown transcript format.

## Run the standalone app

You'll need [Node.js](https://nodejs.org) 18 or newer and at least one
[model provider](#connect-a-provider). A single model can play all three roles.

```bash
git clone https://github.com/mmacy/debate-arena.git
cd debate-arena/standalone
npm ci
npm start
```

The server opens your browser and prints its local address, usually
<http://127.0.0.1:4757>.

1. Enter a statement such as **Cities should make public transit free.**
   You can also select **Suggest a topic**.
2. Search by model or provider to choose **Pro**, **Con**, and **Judge**.
   The arrows between the portraits swap the two debaters.
3. Pick one to three rebuttal rounds and select **Start debate**. Each side
   gives an opening statement, one reply per round, and a closing argument.

The transcript follows the speaker as each turn streams in. Scroll back or
choose a phase to revisit an argument. **Jump to latest** resumes following
the debate. **Stop debate** ends a run early.

## Keep the verdict

![Sample verdict explaining a win for Con, with options to copy, download, or save the transcript.](docs/debate-arena-verdict.png)

After the verdict, select **Save** to review the file name and destination.
**Save transcript** writes a Markdown file to the server's `debates/` folder.
Use **⌘S** on macOS or **Ctrl+S** on Windows and Linux for a quick save.
If the file already exists, the app numbers the new copy. **Copy path**
gives you the full path to the saved file.

**Download** saves through your browser. **Copy Markdown** puts the same
content on the clipboard. Each export includes the resolution, models, timing,
winner, speeches, and judge's decision. The screenshots above use sample data.

## Connect a provider

Debate Arena checks for available models on startup. In the browser, select the
model count in the header to inspect provider warnings or **Reload models**.
Restart the server if you change its environment variables.

| Provider | Local setup |
| --- | --- |
| [Ollama](https://ollama.com) | Start Ollama and pull a model, for example `ollama pull llama3.2`. |
| Anthropic | Run `ant auth login` or set `ANTHROPIC_API_KEY`. |
| Microsoft Foundry and Azure OpenAI | Run `az login`. The app discovers chat deployments in the active subscription. |
| OpenAI | Set `OPENAI_API_KEY`. |
| Mistral | Set `MISTRAL_API_KEY`. |
| Google Gemini | Set `GEMINI_API_KEY` or `GOOGLE_API_KEY`. |
| Google Vertex AI | Set `GOOGLE_CLOUD_PROJECT` and configure Application Default Credentials. |

For Foundry, search by resource or deployment name. Set
`AZURE_FOUNDRY_ENDPOINT` to pin a resource or
`AZURE_FOUNDRY_AUTO_DISCOVER=false` to skip automatic discovery.
See the [Foundry setup guide](standalone/README.md#microsoft-foundry-setup)
for subscription selection and restricted environments.

The [standalone guide](standalone/README.md#configuration) covers endpoint
overrides, Gemini setup, token limits, and the save directory.

## Privacy

The selected providers receive the resolution and prior speeches. To keep the
debate on your machine, choose a local Ollama server for all three roles.
The browser loads its fonts and artwork from the local server.

Keep provider credentials in your environment or CLI profile. Review transcripts
before sharing them. They include model identifiers and may include Azure
resource and deployment names. Git ignores the default transcript directories.

## Run the Copilot CLI extension

Start [GitHub Copilot CLI](https://github.com/github/copilot-cli) from the
repository root with `copilot`, then run `/debates` to open the native window.
See the [extension guide](.github/extensions/debates/README.md) for commands
and the [saved file format](.github/extensions/debates/README.md#saved-file-format).

![Copilot CLI extension showing the verdict on static typing.](docs/debate-arena.png)

## Development

The browser app and extension share [provider discovery and streaming](shared/providers.mjs).
Run the provider and transcript tests from the repository root.

```bash
node --test shared/*.test.mjs standalone/save.test.mjs
```

## License

Debate Arena is released under [CC0 1.0 Universal](LICENSE).
The bundled [Fraunces](standalone/public/fonts/fraunces-LICENSE.txt) and
[Atkinson Hyperlegible Next](standalone/public/fonts/atkinson-LICENSE.txt)
fonts retain their SIL Open Font Licenses.

---

<p align="center">
  <img src="docs/vcn-software-logo.png" alt="VCN Software" width="400">
</p>
