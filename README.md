# CBR Studio

A web platform for building **explainable decision models with case-based reasoning (CBR)**, for any domain.

You name a decision you want to automate, such as "is this real-estate lead worth pursuing?" A short AI chat pins down the exact decision. A second AI step then drafts the whole model: the factors that matter, the questions to ask a customer, and a starting bank of synthetic example cases, which you replace or extend with real ones. New cases are scored by their similarity to past cases, so every prediction points back to the concrete cases it was based on.

![Prediction result: a dynamic profile blended from the three closest cases, a positive match at 93.1% similarity, and a weighted top-3 vote](docs/screenshots/07-predict-result.png)

---

## Why case-based reasoning

Many business decisions, such as lead qualification, claim approval or tenant screening, have few historical examples and need answers people can explain. CBR handles both. It is an instance-based machine-learning method, in the same family as k-nearest neighbours, and it works the way an experienced professional does: find the past cases most like this one and reuse what happened in them. It learns from every stored case instead of a training run, so it needs no large dataset, and a prediction can always be explained as "these clients looked most like this one."

## Features

- **AI model builder.** A short streaming chat (1–2 questions) pins down the exact decision to automate. A second AI step, optionally backed by web research, generates the complete model: parameters, customer-facing questions with weights, and labelled synthetic example cases.
- **AI model editor.** A chat panel on each editing page turns plain-English requests ("add a parameter for credit score") into database changes through LLM tool calls. On the Predict page it answers questions such as "explain this result".
- **Domain-agnostic model design.** Parameters can be numeric ranges, categories or yes/no, and each is encoded on a 0–1 scale.
- **Two-level weighting.** Plain-language *broad questions* map to one or more technical parameters. Experts weight the questions, and each question's weight is split across its parameters.
- **Case bank.** Historical cases with positive or negative outcomes, added by form or by CSV import (simple comma-separated files).
- **Prediction and matching.** Weighted cosine similarity against every stored case. The result shows the nearest-neighbour outcome, a similarity-weighted vote of the top 3 matches, and the 5 most similar cases and sub-profiles.
- **Personas.** Hybrid *sub-profiles* average several base cases into a new customer type. *Dynamic profiles* blend a prediction's 3 closest cases and can be saved.
- **Asset / product matching.** A library of products or solutions is ranked against the blended profile, which supports recommendations as well as yes/no decisions.

## How a prediction works

```mermaid
flowchart LR
    A[User answers] -->|normalize 0–1| B(V_user)
    W[Question weights] -->|split per parameter| C[Parameter weights]
    B --> D{Weighted cosine similarity}
    C --> D
    D --> E[1-NN outcome + similarity]
    D --> F[Top-3 weighted vote]
    D --> S[Rank sub-profiles]
    D --> G(V_logic: similarity-weighted<br/>blend of the top 3 cases)
    G --> H[Rank assets]
```

1. **Normalize.** Each answer is encoded on a 0–1 scale.
   - Numbers use min–max scaling within the parameter's range (clamped). A numeric parameter with no range is passed through unscaled, so every numeric parameter should have a min and max.
   - Categories are encoded by their position in the list, so the list should be in a meaningful order. For example, `Low, Medium, High, Critical` becomes `0, 0.33, 0.67, 1`.
   - Yes/no becomes 1/0.
2. **Weight.** Each broad question's weight is split equally across the parameters it maps to. A parameter under several questions sums its shares, and unmapped parameters get an equal fallback share. All parameter weights are then rescaled to sum to 1.
3. **Compare.** Similarity between the input (V_user) and each stored case or sub-profile is weighted cosine similarity:

   ```math
   \text{sim}(a,b)=\frac{\sum_i w_i a_i b_i}{\sqrt{\sum_i w_i a_i^2}\sqrt{\sum_i w_i b_i^2}}
   ```

4. **Decide.** The prediction is the outcome of the most similar case (1-nearest-neighbour). A similarity-weighted vote of the top 3 cases gives a second opinion with its own confidence share.
5. **Blend.** The top 3 cases are averaged by similarity into **V_logic**, an "ideal profile" for this input. Assets are ranked against V_logic, and the blend can be saved as a reusable profile.

The full method, including the table layout the model is built from, is in [docs/CBR_METHODOLOGY.md](docs/CBR_METHODOLOGY.md).

## Architecture

```mermaid
flowchart TB
    subgraph Browser["React SPA (Vite + TypeScript)"]
        UI["Pages: models, parameters, questions, cases,<br/>sub-profiles, weights, assets, predict, settings"]
    end
    subgraph Supabase
        DB[(PostgreSQL)]
        subgraph EF["Edge Functions (Deno)"]
            CA[chat-assistant]
            GM[generate-cbr-model]
            CE[chat-editor]
            CP[cbr-predict]
            DS[dynamic-subprofile]
            SP[calculate-sub-profile-values]
        end
    end
    LLM[["Gemini 2.5 Flash<br/>(OpenAI-compatible gateway)"]]
    PX[["Perplexity Sonar<br/>(domain research)"]]

    UI -->|supabase-js| DB
    UI -->|SSE stream| CA
    UI --> GM & CE & CP & DS & SP
    CA & GM & CE --> LLM
    GM & CE --> PX
    CE -->|recalculate| SP
    CE & CP & DS & SP --> DB
```

### Frontend
- **React 18 + TypeScript**, built with **Vite**
- **Tailwind CSS** and **shadcn/ui** (Radix UI primitives), lucide-react icons and Radix toasts
- **React Router** with 10 routes: a guided flow from Parameters → Questions → Cases → Weights → Predict, plus sub-profiles, assets and settings
- **Supabase JS client** for data access, and TanStack Query on the settings page
- A streaming chat client that reads server-sent events token by token from the Edge Function

### Backend: Supabase Edge Functions (Deno / TypeScript)

| Function | What it does |
|---|---|
| `chat-assistant` | Streams the short scoping chat from the LLM (SSE) |
| `generate-cbr-model` | Optionally researches the domain with Perplexity, then forces an LLM function call that returns the whole model as structured data |
| `chat-editor` | Runs the editor chat. The LLM calls `add_items` / `update_items` / `delete_items` tools, which the function executes against the database. New question weights are proposed from research. |
| `cbr-predict` | Normalization, weight derivation, weighted cosine similarity against cases and sub-profiles, 1-NN and top-3 vote, V_logic blend and asset ranking |
| `dynamic-subprofile` | Builds and optionally saves a blended profile from a prediction's nearest cases |
| `calculate-sub-profile-values` | Averages member cases into a sub-profile's parameter values |
| `train-weights` | Placeholder. Learning weights from data is being redesigned for question-level weights. |

Shared logic for normalization and weight derivation lives in [`supabase/functions/_shared/`](supabase/functions/_shared/).

### AI integration
- **Gemini 2.5 Flash** through an OpenAI-compatible chat-completions gateway
- **Structured output through forced function calling.** The model generator and editor require the LLM to answer with a specific tool call, and those arguments are parsed as JSON.
- **Retrieval for grounding.** Perplexity Sonar supplies domain research before a model or a question weighting is generated.
- **Streaming** responses over SSE for the scoping chat
- Rate-limit (429) and quota (402) responses from the AI provider are mapped to clear user-facing errors

### Data model (PostgreSQL)

Every model-specific value is stored per item × parameter, so one schema fits a model from any industry.

| Table | Holds |
|---|---|
| `cbr_models` | One decision model: name, domain, outcome description, weight method |
| `parameters` | The model's factors: type, range or allowed values, order |
| `broad_questions` / `question_parameter_mappings` | Customer-facing questions, their weights, and which parameters each covers |
| `cases` / `case_values` | Historical cases with outcomes, and their raw and normalized values |
| `sub_profiles` / `sub_profile_members` / `sub_profile_values` | Hybrid and dynamic profiles and their averaged values |
| `solutions` / `solution_values` | Assets or products to match, and their parameter values |
| `chat_messages` | Legacy chat log table from the first migration; not used by the current app |

Deleting a model cascades to everything that belongs to it.

## Screenshots

| Build the model | Use the model |
|---|---|
| ![Parameters](docs/screenshots/02-parameters.png) **Parameters**: typed factors, each encoded on a 0–1 scale | ![Model library](docs/screenshots/01-dashboard.png) **Model library**: saved CBR models, each with its own parameters, cases and weights |
| ![Broad questions](docs/screenshots/03-broad-questions.png) **Broad questions**: plain-language questions mapped to parameters, with the AI editor alongside | ![Model overview](docs/screenshots/06-settings.png) **Model overview**: every part of a model, plus CSV export |
| ![Case bank](docs/screenshots/04-cases.png) **Case bank**: historical cases with outcomes, from a form or CSV | ![Weights](docs/screenshots/05-weights.png) **Question weights**: expert weighting, normalized on save |

## Running locally

Requirements: Node.js 20+ and a Supabase project.

```sh
git clone https://github.com/ronenattiasronen/CBR-Studio.git
cd CBR-Studio
npm install
cp .env.example .env   # fill in your Supabase project URL and anon key
npm run dev            # http://localhost:8080
```

For the backend:

1. Link your project: `supabase link --project-ref <ref>`.
2. Apply the migrations: `supabase db push`.
3. Deploy the functions: `supabase functions deploy`.
4. Set the Edge Function secrets `AI_GATEWAY_API_KEY` and `PERPLEXITY_API_KEY`. The gateway key is for the OpenAI-compatible endpoint the functions call. Perplexity is optional for model generation, but the AI editor needs it to add questions, because new question weights come from research.

## Project status and limitations

This is a working prototype, not a production service.

- **No authentication.** Database policies and Edge Functions are open, so any visitor can edit any model. Production use would need user accounts and per-user access rules.
- **ML-learned weights** are being redesigned for question-level weights. Weights are currently set by experts.
- **Migrations are behind the deployed database.** The migrations create the asset tables as `assets` / `asset_values`, but the deployed database later renamed them to `solutions` / `solution_values`. That rename isn't in a migration yet, so on a fresh `supabase db push` the Assets page and asset ranking won't work until it is added.
- **Similarity is cosine (angle-based).** It ignores overall magnitude: two cases with the same proportions but different levels score as identical, and parameters at their minimum value (0) don't contribute to the match.
- The prediction "confidence" is the raw similarity of the closest case, not a calibrated probability.

## Tech stack

React · TypeScript · Vite · Tailwind CSS · shadcn/ui · Radix UI · React Router · TanStack Query · Supabase (PostgreSQL, Edge Functions, Deno) · Gemini 2.5 Flash · Perplexity Sonar · Server-Sent Events · LLM function calling
