# Diagrams

Architecture diagrams used in the project README (white background). Each `.mmd` file is the Mermaid source; each `.png` is its render. Content follows `doc/InPlay_工程架构设计.md` and `doc/InPlay_Agent架构方案.md`.

| File | Shows |
|---|---|
| `system-architecture` | Processes, data flow, hosted services |
| `agent-pipeline` | The four agent systems, three jobs and human checkpoints |
| `intent-system` | ① idea → StoryBrief |
| `character-system` | ② StoryBrief → cast + portraits |
| `story-system` | ③ storyline architecture → scene production |
| `visual-system` | ④ scene images with reference portraits |
| `generation-dag` | Parallel steps and dependencies across the three jobs (dashed = parallel steps added in the speed-up round) |

Colour legend: gold = LLM node, teal = deterministic code, green = image model, red hexagon = human checkpoint, dashed grey = planned (P1).

## Re-render after editing a `.mmd`

Uses mermaid-cli with your local Chrome (no Chromium download):

```bash
npm i -g @mermaid-js/mermaid-cli
```

```bash
mmdc -i story-system.mmd -o story-system.png -c mermaid.config.json -b "#ffffff" -s 2 -w 1600 -p puppeteer.json
```

where `puppeteer.json` contains `{"executablePath": "C:/Program Files/Google/Chrome/Application/chrome.exe"}`, with the path changed to your Chrome install.
