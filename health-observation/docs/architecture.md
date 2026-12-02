# Architecture

The app uses a plain browser UI, a Node.js HTTP server, and one local JSON store. The static demo can be shared independently. Start the server for persistent answers, saved reviews, and browser-based model generation.

## How the parts fit

1. The browser submits a dated answer to the server. The server validates the choices and saves the journal.
2. A review request supplies an end date. The server retrieves the latest seven days and the preceding three weeks, then builds the prompt using shared review logic.
3. The Ollama adapter returns structured observations with citations. The server checks each cited value against the same journal snapshot and saves the review if that snapshot still applies.
4. The browser renders citation dates as buttons that open the corresponding timeline entries.

Editing an answer clears saved reviews whose four-week input included that date. The local store writes the updated journal to a temporary file and then replaces the previous file. Run one server instance per store directory.

## HTTP API

Use `repeat`, `isolated`, `missing`, or `local` as the journal ID. The three sample journals can be reset independently.

| Request | Payload | Result |
| --- | --- | --- |
| `GET /api/journals/:id` | | Answers, saved reviews, and default review date |
| `POST /api/journals/:id/answers` | `date`, `answer` | Updated journal |
| `POST /api/journals/:id/reviews` | `date` | Validated review and its source |
| `POST /api/journals/:id/reset` | Empty JSON object | Restored synthetic journal |

Dates use the day the answer was submitted. See the [answer schema](input.md). The default repeat scenario has a labeled reference report available without a model. Other reports use the configured local model.

## Comparison with the chatbot reference

The [Vercel AI Chatbot](https://github.com/vercel/chatbot) uses Next.js for webpages and API routes. Its [chat route](https://github.com/vercel/chatbot/blob/main/app/%28chat%29/api/chat/route.ts) orchestrates requests to model providers, and its server-side code manages chat history and access to that history. Health Observation applies these responsibilities to journal entries and weekly reports. The report endpoint returns one validated JSON document, and the browser opens individual answers by date.
