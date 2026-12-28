# Automora Redesign — Light House Edition

## Direction

A warm, editorial menswear operating system rather than a dark admin template. The visual language is built from ivory paper, espresso type, champagne accents and real photography. Operational screens stay calm and data-led; the entrance, dashboard and catalogue carry the brand atmosphere.

## Palette

| Token | Value | Use |
|---|---|---|
| Warm Ivory | `#F7F4ED` | Page background |
| Soft Cream | `#EEE9DE` | Editorial panels, active sidebar |
| Pure White | `#FFFDF9` | Cards, tables, forms |
| Sand Beige | `#E7DDCB` | Borders and quiet dividers |
| Espresso | `#302820` | Primary text and primary buttons |
| Warm Grey | `#81796F` | Secondary text |
| Champagne Gold | `#B89A68` | Accents, focus, editorial italics |
| Muted Sage | `#879078` | Positive states |
| Clay | `#AD6F5B` | Caution/negative states |

## Typography

- **Cormorant Garamond** for editorial page titles, catalogue names, statistics and document headings.
- **Manrope Variable** for navigation, tables, forms, labels and all operational content.
- Page titles are expressive but operational headings are kept smaller than the previous dark theme.

## Photography

- Locally stored, licensed Pexels photography is registered in `docs/PHOTOGRAPHY.md`.
- Product catalogue and POS use real garment/editorial photographs with per-product focal crops.
- Fabric cards use real textile photography.
- Missing product images are shown as an explicit **Photography pending** state; fake illustrations are not substituted.
- Product records accept an approved local path or image URL in create/edit.
- The optional product gallery uses photography-first interaction with a hover/zoom detail view.
- Fabric detail includes an optional Three.js cloth-drape study, lazy-loaded and rendered from the approved textile photograph. The photograph remains the default; reduced-motion users get a static cloth still.

## Experience changes

- New branded staff entrance with editorial atelier photography and demo-role shortcuts.
- Role-aware navigation and layouts preserved; permissions remain enforced by the API.
- Dashboard restructured around an editorial welcome, real atelier photography, priorities, trade chart, pipeline, invoices and fittings.
- Catalogue rebuilt as a photographed collection with category editorial tiles, photo-led cards, variant selection and a detail gallery.
- POS uses photography while keeping the counter workflow fast.
- Measurements, clients, bespoke orders and production gain editorial house bands without losing operational density.
- Light theme applied consistently to invoices, clients, measurements, appointments, tailoring, production, fabric, inventory, procurement, finance, reports, notifications, users, audit and settings.

## Phase checklist

- [x] Phase A — light design tokens, fonts, reusable surfaces, controls and tables.
- [x] Phase B — entrance, shell, role-aware navigation and editorial layouts.
- [x] Phase C — dashboard, catalogue, product detail and photography.
- [x] Phase D — POS, invoice, client and measurement presentation.
- [x] Phase E — bespoke, production, fabric and inventory presentation.
- [x] Phase F — procurement, finance, notifications, reports and control modules.
- [x] Phase G — responsive review, reduced motion, build and browser checks.

## Functional constraints preserved

- No backend route, schema, auth, permission or business workflow was removed.
- Server-side pricing, stock, GST, numbering, idempotency and approval rules remain authoritative.
- Existing forms and actions keep their loading, empty, error and success states.
- Seeded/live records remain the only source of dashboard and report figures.
