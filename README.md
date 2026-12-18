# Het doolhof van Sint Pepijn

Open de website via een lokale webserver of publiceer de bestanden als statische website. Loop met WASD en kijk rond met de muis of pijltjestoetsen. Op een aanraakscherm beweeg je links en kijk je rechts rond. Vind de gouden deur om te winnen. Met de knop ⛶ onder de plattegrond zet je volledig scherm aan of uit (niet op een iPhone; Safari ondersteunt dat daar niet).

## Piet

Na 10 seconden wordt Piet (met roe) wakker en achtervolgt je door het doolhof, net als de oppas in het puzzelspel. Hij is iets trager dan jij; als hij je pakt kun je opnieuw proberen. Het sprite is `assets/piet.png` (transparante PNG) en is te vervangen.

## Gedicht

Het gedicht dat na de gouden deur verschijnt staat in `gedicht.md`. Pas dat bestand aan; een lege regel start een nieuwe strofe en `# Titel` maakt een titel.

## Afdrukken

`afdrukken/gedicht-pepijn.jpg` is een A4-afdruk (300 dpi) met een gedicht en een QR-code naar https://johanmol74-rgb.github.io/SintPepijn/, bedoeld voor op de vingervoetbal-surprise.

## Afbeeldingen

De muur, vloer, het plafond, de lijst en de olieschilderijen staan in `assets/`. Vervang een bestand met dezelfde naam om een afbeelding te wijzigen.

## Foto's aan de muur

Zet foto's in een map `fotos` in deze repository en voeg hun paden toe aan de lijst in `photos.js`, bijvoorbeeld:

```js
const PHOTO_PATHS = ["fotos/foto-1.jpg", "fotos/foto-2.jpg"];
```

Publiceer de foto's en de gewijzigde lijst samen met de website. Ze worden automatisch afgewisseld met de olieschilderijen.
