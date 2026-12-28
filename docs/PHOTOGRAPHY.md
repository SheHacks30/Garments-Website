# Photography & Asset Register

The redesign uses locally stored, licensed stock photography from **Pexels** (Pexels License — free for commercial use, no attribution required). All files live under `client/public/images/` and are served from the application origin. No hotlinked or random image URLs are used at runtime.

When the client supplies approved product photography, replace the files below with the same filenames (or update `client/src/lib/imagery.js` and the product `images` field) and keep the aspect ratios close to the originals.

## Product photography

| Local file | Pexels source | Intended piece |
|---|---|---|
| `products/oxford.jpg` | https://www.pexels.com/photo/28576622/ | The Atelier Oxford |
| `products/midnight-shirt.jpg` | https://www.pexels.com/photo/37079405/ | Midnight Poplin Shirt |
| `products/champagne-shirt.jpg` | https://www.pexels.com/photo/22441297/ | Champagne Silk Shirt |
| `products/graphite-blazer.jpg` | https://www.pexels.com/photo/29995912/ | Graphite Travel Blazer |
| `products/camel-blazer.jpg` | https://www.pexels.com/photo/17842463/ | Camel Wool Blazer |
| `products/ivory-jacket.jpg` | https://www.pexels.com/photo/38642054/ | Ivory Dinner Jacket |
| `products/pleated-trouser.jpg` | https://www.pexels.com/photo/28710324/ | Pleated Wool Trouser |
| `products/stone-trouser.jpg` | https://www.pexels.com/photo/19881716/ | Stone Linen Trouser |
| `products/pocket-square.jpg` | https://www.pexels.com/photo/29998298/ | Silk Pocket Square |

## Product detail photography

| Local file | Pexels source | Use |
|---|---|---|
| `products/detail-shirt.jpg` | https://www.pexels.com/photo/35150391/ | Shirt cuff and placket detail |
| `products/detail-blazer.jpg` | https://www.pexels.com/photo/37678076/ | Blazer cloth and pocket-square detail |
| `products/detail-trousers.jpg` | https://www.pexels.com/photo/33412341/ | Trouser break and finishing detail |

## Editorial photography

| Local file | Pexels source | Use |
|---|---|---|
| `editorial/atelier-fitting.jpg` | https://www.pexels.com/photo/6765062/ | Login, dashboard and atelier narratives |
| `editorial/atelier-sewing.jpg` | https://www.pexels.com/photo/7147610/ | Production and atelier imagery |
| `editorial/fabric-rolls.jpg` | https://www.pexels.com/photo/3965543/ | Cloth library fallback and editorial bands |
| `editorial/atelier-mannequin.jpg` | https://www.pexels.com/photo/6764954/ | Bespoke / tailoring imagery |
| `editorial/tailor-measuring.jpg` | https://www.pexels.com/photo/6765645/ | Measurements and fitting imagery |
| `editorial/editorial-shirt.jpg` | https://www.pexels.com/photo/1043474/ | Catalogue category fallback |
| `editorial/atelier-team.jpg` | https://www.pexels.com/photo/6766299/ | Tailor / production imagery |

## Fabric photography

| Local file | Pexels source | Intended cloth |
|---|---|---|
| `fabrics/midnight-wool.jpg` | https://www.pexels.com/photo/6276044/ | Super 130s Midnight Wool |
| `fabrics/camel-cashmere.jpg` | https://www.pexels.com/photo/14882516/ | Camel Cashmere Jacketing |
| `fabrics/ivory-silk.jpg` | https://www.pexels.com/photo/8465948/ | Ivory Silk Faille |
| `fabrics/blue-poplin.jpg` | https://www.pexels.com/photo/7232406/ | Powder Blue Cotton Poplin |
| `fabrics/egyptian-cotton.jpg` | https://www.pexels.com/photo/7794365/ | Ivory Egyptian Cotton |
| `fabrics/irish-linen.jpg` | https://www.pexels.com/photo/5908241/ | Stone Washed Irish Linen |

## Rules going forward

- Do not replace these with generated placeholder illustrations.
- Do not hotlink temporary stock URLs in production.
- If a product has no approved photograph, the interface explicitly shows **Photography pending** rather than a fake garment rendering.
- Keep product images portrait-oriented (roughly 3:4 or 4:5) and on warm neutral backgrounds where possible.
- Real garment photography always takes priority over the optional technical sketch/3D view.
