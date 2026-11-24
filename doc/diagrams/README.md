# Diagrams

Architecture diagrams used in the project README (white background). Each `.mmd` file is the Mermaid source; each `.png` is its render. Content follows the current code (updated 2026-11-23, including the ToB knowledge-base features in `doc/11.21更新 私有知识库/`).

| File | Shows |
|---|---|
| `system-architecture` | Processes, data flow, hosted services |
| `agent-pipeline` | The four agent systems, three jobs and human checkpoints |
| `intent-system` | ① idea → StoryBrief |
| `character-system` | ② StoryBrief → cast + portraits |
| `story-system` | ③ storyline architecture → scene production |
| `visual-system` | ④ scene images with reference portraits |
| `generation-dag` | Parallel steps and dependencies across the three jobs |
| `rag-architecture` | Knowledge base: indexing, scoped retrieval and verification during generation, snapshot, player and training report |

Colour legend: gold = LLM node, teal = deterministic code, green = image or embedding model, grey cylinder = stored data, red hexagon = human checkpoint, dashed grey = planned (P1) or alternative backend.

## Re-render after editing a `.mmd`

Uses mermaid-cli with your local Chrome (no Chromium download):

```bash
npm i -g @mermaid-js/mermaid-cli
```

```bash
mmdc -i story-system.mmd -o story-system.png -c mermaid.config.json -b "#ffffff" --size 3000 -p puppeteer.json
```

where `puppeteer.json` contains `{"executablePath": "C:/Program Files/Google/Chrome/Application/chrome.exe"}`, with the path changed to your Chrome install.

Tip: Mermaid ignores a subgraph's `direction` when edges cross its border, so link subgraphs as blocks (`A --> B` between subgraph ids) to keep the layouts compact.
