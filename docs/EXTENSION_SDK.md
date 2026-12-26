# Screen Dive Extension SDK

Plugins live in `plugins/<plugin-id>/manifest.json` and are discovered locally by Screen Dive at startup.

## Manifest Schema

```json
{
  "id": "my-plugin-id",
  "name": "Human Readable Name",
  "version": "1.0.0",
  "description": "What your extension does.",
  "author": "Your Name",
  "category": "Productivity",
  "permissions": ["screen:read", "overlay:draw"],
  "actions": [
    {
      "id": "my_action",
      "label": "Run Action",
      "description": "Short description shown on the Extensions screen."
    }
  ]
}
```

## Security Rules

- Extensions are explicitly enabled/disabled by the user.
- Extensions cannot override `Observe` mode, sensitive-window protection, password-field redaction, or Emergency Stop.
- Extensions cannot expose Screen Dive sessions to external agents.
