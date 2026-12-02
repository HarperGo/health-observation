# Health Observation

A prompt-first AI demo for turning simple daily check-ins into a weekly review with evidence you can trace back to the original answers.

The project starts with a question from family caregiving. What might we notice over time if we asked a few ordinary things every day? How much did you eat at dinner? How often did you wake last night? How much did you walk? Each answer is small. A series of answers gives a model enough context to look for recurring changes and suggest what to check next.

**[Read the weekly review prompt](prompts/weekly-review.js)** · [Try the browser demo](index.html) · [See an example model response](examples/expected-review.json) · [Review the evaluation cases](docs/evaluation.md)

## Quickstart

Requires Node.js 20.6 or later. The examples use synthetic records and the CLI has no package dependencies.

### Run the web app

```sh
npm start
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000). Select the repeat scenario and click **查看参考回顾** to explore a hand-authored review and its linked diary entries. **我的本地记录** opens a blank journal. The server saves answers and reviews on your machine, and editing a cited period clears its saved review.

For live generation, start a local Ollama model, fill in [the environment template](.env.example), and start the server with `node --env-file=.env server/index.js`. Click **生成 AI 回顾** from a journal with answers. The same prompt and citation check power the CLI.

### Copy the prompt into a model

```sh
node review.js sample repeat > sample-answers.json
node review.js prompt sample-answers.json 2026-11-29
```

Paste the printed prompt and its attached four-week input into a model. The Chinese diary and Simplified Chinese output reflect the original family-facing use case. [Input format](docs/input.md)

### Generate a review with a local model

Start [Ollama](https://ollama.com/) and install a local model. Run `ollama list` for the installed tag. Copy [the environment template](.env.example) to `.env` and set `HEALTH_OBSERVATION_MODEL` to that tag.

```sh
node --env-file=.env review.js ai-demo repeat
node --env-file=.env review.js ai sample-answers.json 2026-11-29
```

The runner calls the local Ollama chat endpoint, parses the JSON response, and checks that each cited date, field, and answer matches the input. [Ollama Chat API](https://docs.ollama.com/api/chat)

### Explore the browser demo

Open [index.html](index.html) directly for the static demo. Try the mobile questionnaire, date-linked evidence, and the three simulated scenarios. The browser renders a rule-based preview and exposes the same copyable prompt under **查看 AI 回顾材料**. [Project walkthrough](case.html)

![Rule-based preview showing dates that open original answers](report.png)

## How it works

1. Collect four everyday answers and an optional diary note.
2. Retrieve the seven-day review period and its preceding three weeks. Align dinner with the next day's answer about the preceding night. Preserve unanswered fields and missing days.
3. Send dated records, coverage, and comparable-night counts through the [weekly review prompt](prompts/weekly-review.js). The prompt asks for up to two observations, evidence, a tentative explanation, and a concrete follow-up.
4. Check structured output and exact evidence values. Reviewers can use those dates to inspect the answers in the demo or run `node review.js entry sample-answers.json 2026-11-24`.

The [reference output](examples/expected-review.json) is hand-authored. It shows how to cite three paired nights and how to turn a note about later dinners into a question about schedule changes.

## Repository map

| Layer | Role |
| --- | --- |
| [Browser UI](app.js) | Questionnaire, timeline, review controls, and evidence links |
| [HTTP server](server/index.js) | Validates requests, builds review context, and saves completed reviews |
| [Local storage](server/store.js) | Persists journals and reviews across restarts |
| [Review logic](observation.js) | Selects the four-week window and calculates comparable nights |
| [Prompt](prompts/weekly-review.js) and [model adapter](model.js) | Define the output, call Ollama, and check cited facts |
| [CLI](review.js) | Exports prompts, runs model reviews, and retrieves dated answers |
| [CI workflow](.github/workflows/tests.yml) | Runs tests on pushes and pull requests |

See [architecture and API](docs/architecture.md) for the request flow and the mapping to the Vercel chatbot reference.

## Evaluation

```sh
npm test
```

Tests cover date alignment, missing answers, prompt assembly, rejection of unsupported citations, and the HTTP workflow with a simulated model response. The integration test also verifies persistence after restarting the server. The [evaluation guide](docs/evaluation.md) lists cases for checking real model outputs. The current repository has no live-model benchmark results.

## Scope

This demo explores personal trends over a rolling four-week window. Static mode keeps edits in the current session. Server mode is a single-user local app bound to loopback, with data stored under the Git-ignored `private/` directory. Model reviews are intended for observation and family conversation. Use synthetic data when sharing examples publicly.
