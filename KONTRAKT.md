# Rozhraní mezi soubory (VR ping-pong)

Vše je vanilla JS + A-Frame 1.8.0 (globální `AFRAME`, `AFRAME.THREE`), bez buildu, běží na GitHub Pages (jen relativní cesty, žádný backend).
Pořadí skriptů v index.html: aframe → js/interakce.js → js/spolecne.js → js/prostredi.js → js/palka.js → js/micek.js → js/souper.js → js/hra.js.

Globální objekt `PP` (js/spolecne.js): rozměry stolu, míčku, pálky, pole `PP.palky`, `PP.micek`, `PP.strana(z)`.

## js/prostredi.js – komponenta `pp-prostredi` (na <a-entity pp-prostredi>)
Postaví stůl (deska, bílé linky, středová čára, nohy), síť se sloupky, hezkou halu (podlaha, stěny/okolí, světla). Jen primitiva/three.js geometrie, generované canvas textury povolené. Žádné jiné komponenty na ní nezávisí kromě rozměrů z PP.STUL.

## js/palka.js – komponenta `pp-palka-hrac` (na <a-entity pp-palka-hrac>)
Pálka připevněná k ruce hráče (hand tracking, bez ovladačů; výchozí pravá ruka, schéma `ruka: right|left`). Na PC: pálka sleduje myš v rovině nad stolem na straně hráče.
V init se zaregistruje: `PP.palky.push({ el, kdo: 'hrac', poza: fn })`, kde `poza()` vrací `{ pos, normala, rychlost }` (THREE.Vector3, světové souřadnice, rychlost v m/s, normála = osa kolmá na plochu pálky) nebo `null`, když ruka není vidět.

## js/micek.js – komponenta `pp-micek` (na <a-sphere id="micek" pp-micek>)
Fyzika míčku: gravitace, odpor vzduchu, (volitelně spin/Magnus), odraz od desky (koeficient ~0.9 vertikálně), náraz do sítě, odpal pálkou (spojitá kolize – substepy, aby rychlá pálka míček nepřeskočila; nová rychlost = odraz relativní rychlosti + rychlost pálky). Pokud má pálka funkci `odpal`, použije se její výsledek místo fyzikálního odrazu.
Nastaví `PP.micek = this`. API: `this.pos`, `this.vel` (THREE.Vector3), `this.aktivni` (bool), `podej(pos, vel)` (nastaví a aktivuje), `zastav()`.
Události emituje na scéně (`sceneEl.emit`): `pp-stul` {strana}, `pp-uder` {kdo}, `pp-sit`, `pp-podlaha` {pos}. Po `pp-podlaha` se sám zastaví. Míček je uvnitř rigu? NE – je ve světových souřadnicích přímo ve scéně.

## js/souper.js – komponenta `pp-souper` (na <a-entity pp-souper>)
AI soupeř: viditelná pálka (+ jednoduchá postava/ruka volitelně) na straně soupeře. Předpovídá dráhu míčku (`PP.micek.pos/vel`), přesune pálku do místa úderu s omezenou rychlostí, registruje se do `PP.palky` s `kdo: 'souper'` a funkcí `odpal(micek)`, která vrátí rychlost tak, aby míček přeletěl síť a dopadl na stranu hráče (s náhodnou chybou podle obtížnosti). Schéma `obtiznost: 1..3`. Taky umí podávat: metoda `podani()` volaná hrou.

## js/hra.js – komponenta `pp-hra` (na <a-scene> nebo <a-entity pp-hra>)
Pravidla a průběh: skóre do 11 (rozdíl 2), střídání podání po 2 bodech, vyhodnocení bodu z událostí (dopad na vlastní stranu, 2× dopad, síť, podlaha, mimo stůl), tabule skóre (a-text), zvuky přes WebAudio (syntetizované: odraz od stolu, úder pálkou, bod), menu tlačítky `tlacitko` (Nová hra, Obtížnost). Podání hráče: míček se objeví ve vzduchu nad stolem před hráčem (nebo nad levou rukou) a visí/vyskočí, hráč ho odpálí. Po bodu krátká pauza a další podání.
