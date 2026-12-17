# VR ping-pong – Meta Quest 3 + A-Frame

Stolní tenis v plně virtuální realitě (VR) pro Meta Quest 3. Hraje se **jen rukama (hand tracking), bez ovladačů**, proti počítačovému soupeři. Vše je statické HTML + JavaScript (A-Frame 1.8), bez serveru a bez buildu – běží přímo na GitHub Pages.

## Ovládání
| Co | Jak |
|----|-----|
| Pálka | Drží se v **pravé ruce** (změna v `index.html`: `pp-palka-hrac="ruka: left"`). Stačí máchnout rukou. |
| Podání | Když podáváš ty, míček visí ve vzduchu kousek za koncem stolu a pohupuje se. Odpal ho tak, aby dopadl na stranu soupeře. |
| Menu | Vlevo od tebe v úrovni pasu. Tlačítka zmáčkneš prstem (nebo paprskem z ruky a štípnutím): **Nová hra**, **Pauza / Pokračuj**, **Obtížnost 1 / 2 / 3**. |
| PC (bez brýlí) | Pálka sleduje myš nad stolem, rozhlížení tažením myší, tlačítka klikem. |

## Pravidla
- Hraje se do 11 bodů, je potřeba vyhrát o 2 body.
- Podání se střídá po 2 bodech, od stavu 10:10 po každém bodu.
- Bod ztrácí ten, kdo udeřil, když míček nedopadne na stranu soupeře (dopad na vlastní stranu, aut, síť).
- Bod ztrácí příjemce, když míček dopadne dvakrát na jeho stranu nebo ho po dopadu nevrátí.
- Skóre ukazuje tabule u stolu, krátké zprávy („Bod!“, „Síť“, „Aut“, „Vyhrál jsi!“) se objeví nad stolem. Zvuky jsou syntetizované přes WebAudio.

## Spuštění na GitHub Pages
1. Nahraj repozitář na GitHub.
2. *Settings → Pages → Deploy from a branch*, větev `main`, složka `/ (root)`.
3. V brýlích Quest otevři v prohlížeči adresu `https://<uzivatel>.github.io/<repozitar>/` a klikni na tlačítko VR.
4. Hand tracking musí být v Questu zapnutý (Nastavení → Pohyb → Sledování rukou). Ovladače odlož.

Lokálně stačí libovolný statický server, např. `python3 -m http.server` (WebXR v brýlích potřebuje HTTPS, proto GitHub Pages).

## Soubory
- `index.html` – scéna (hráč, ruce, stůl, pálky, míček).
- `KONTRAKT.md` – rozhraní mezi soubory.
- `js/interakce.js` – ovládání rukama (dotyk, tlačítka, paprsky), **neupravovat**.
- `js/spolecne.js` – společné konstanty (`PP`): rozměry stolu, míčku, pálky.
- `js/prostredi.js` – stůl, síť, hala, světla.
- `js/palka.js` – pálka v ruce hráče.
- `js/micek.js` – fyzika míčku a odpaly.
- `js/souper.js` – AI soupeř (3 obtížnosti), podání soupeře.
- `js/hra.js` – pravidla, skóre, tabule, zprávy, zvuky, menu.
- `modely/` – případné `.glb` modely.
