# Design notes

## Subject
A pocket food checker for Indians with type 2 diabetes, often older, often on a phone in a shop or at the table. Primary job: answer "can I eat this, and what instead?" in one glance.

## Tokens
| Name | Hex | Use |
|---|---|---|
| Curry leaf | `#0E4D35` | Brand ground: header, hero, page heads |
| Haldi | `#F2B23A` | Support: thali dal, focus ring on dark, highlights |
| Lal mirch | `#C8321F` | The one action colour: Scan, primary buttons |
| Steel | `#DDE3E6` | The thali, quiet surfaces, dividers |
| Ink | `#17231D` | Text |
| Paper | `#FFFFFF` | Ground |

Severity ladder, used only to mean severity: 1 `#1A7F46`, 2 `#C98A00`, 3 `#E0661B`, 4 `#C9283A`, 5 `#7A0E24`.

## Type
One family, **Archivo** (variable width). Headlines run wide (`font-stretch: 118%`, weight 800), like painted kirana-shop signs; body runs at normal width, weight 400/600. Scale: 13, 15, 17, 20, 24, 30, 40, 56. Body 17px on phones because many users are older.

## Principles
- The steel thali is the one bold thing. Everything around it is quiet.
- The five-bar severity meter is the only structural device for risk. It appears wherever a tier appears, so people learn it once.
- No decoration that does not carry meaning: no accent bars, no hover lifts, no coloured pills around every label.
- Lists, not card grids: foods are read in rows like a menu.
- Red is reserved for the scan action and for "very harmful". Green is reserved for "OK".
- Text always passes WCAG AA; targets are at least 44px; focus is always visible.
