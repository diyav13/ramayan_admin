# Character relationship map API

Admin editor and the consumer app share `GET/POST/PUT/DELETE /characters/:id/relationships`.

## Document shape (stored + write body)

```json
{
  "focusOffsetX": 0,
  "focusOffsetY": 0,
  "focusShortDescription": "Prince of Ayodhya",
  "focusLongDescription": "Seventh avatar of Vishnu…",
  "ties": [
    {
      "id": "uuid",
      "relatedCharacterId": "uuid",
      "label": "Father",
      "category": "family",
      "relativeToCharacterId": "focus-character-uuid",
      "generation": -1,
      "curveBias": 0,
      "offsetX": 0,
      "offsetY": 0,
      "shortDescription": "King of Ayodhya.",
      "longDescription": "Father of Rama and ruler of Ayodhya…",
      "sortOrder": 0
    }
  ]
}
```

| Field | Meaning |
| --- | --- |
| `generation` | Relative to `relativeToCharacterId`: negative = above, `0` = beside, positive = below |
| `curveBias` | S-curve bend, −1…1 (Figma Rel2 connectors) |
| `offsetX` / `offsetY` | Free-position nudge vs auto-layout (board px) |
| `focusOffsetX` / `Y` | Focus-node nudge |
| `shortDescription` | **Required** on save. Per person, 1–120 chars. One-liner on the map card. |
| `longDescription` | **Required** on save. Per person, 1–2000 chars. Body of the app info screen. |
| `focusShortDescription` | **Required** on save. Main character's line under their name (map-only; never the character Title field). |
| `focusLongDescription` | **Required** on save. Main character's info-screen body. |

Legacy rows that stored a bare `ties` array still load; saves rewrite the wrapped document.

### Allies & Enemies (`category: "allies"`)

Rendered as the Rel2 "Allies & Enemies" board, not the family tree:

- `generation < 0` → **ally** (top row, solid gold bus). Admin writes `-1`.
- `generation > 0` → **enemy** (bottom row, dashed red bus). Admin writes `1`.
- `generation === 0` is legacy data and reads as an ally.
- `relativeToCharacterId` is always the focus; `curveBias` / offsets are `0`.
- Cards are ordered left → right by `sortOrder` within each row.
- `label` is the tag on the card (Ally, Friend, Enemy, Adversary, …). Ally is
  green, Enemy is red, any other label is gold.

## GET response (enriched for the app)

In addition to the fields above, GET returns:

- `exists` — whether a map row is saved
- `focus` — `{ id, name, title, imageUrl }`
- `people` — each tie plus `person: { id, name, title, imageUrl } | null`
- `counts` — `{ family, allies, total }`

Admin ignores `people` / `focus` / `counts` and keeps using `ties` + offsets.
