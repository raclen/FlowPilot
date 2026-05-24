# FlowPilot

`FlowPilot` is a Chrome/Edge side panel extension for the basic OpenAI account signup and OAuth handoff flow.

This trimmed version keeps the core OpenAI workflow and removes the `Kiro`, `Plus`, `PayPal`, `GoPay`, and `GPC` branches.

## What remains

- OpenAI signup flow in the side panel
- CPA / SUB2API / Codex2API target selection
- Email provider configuration
- Phone verification settings
- IP proxy settings
- Contribution mode and account records
- Step-by-step execution and auto-run

## What was removed

- `Kiro` flow and related upload / authorize logic
- `Plus` mode and payment branches
- `PayPal`, `GoPay`, and `GPC` checkout helpers
- Session-import branches that only served the removed paid flows

## Load locally

1. Open `chrome://extensions/` or `edge://extensions/`
2. Enable developer mode
3. Choose `Load unpacked`
4. Select `E:\work\FlowPilot`

## Current side panel behavior

- Flow selector only shows `Codex / OpenAI`
- Target selector still supports `CPA`, `SUB2API`, and `Codex2API`
- Basic 11-step OpenAI flow is available in the panel

## Notes

- The extension still includes a large existing codebase around mail, proxy, and phone tooling.
- Some internal compatibility flags may still mention disabled `Plus` capability, but the UI and active browser flow are already reduced to the basic OpenAI path.
