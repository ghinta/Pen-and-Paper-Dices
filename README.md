# Pen-and-Paper-Dices

[**Würfeltisch öffnen**](https://ghinta.github.io/Pen-and-Paper-Dices/)

Deutschsprachige Würfel-App für Pen & Paper. Sie unterstützt W4, W6, W8, W10, W12, W20 und W100. Bis zu 20 Würfel, freie Kombinationen, Modifikatoren von −99 bis +99 sowie Vorteil und Nachteil bei W20-Proben.

## Auf dem iPhone

1. Den Link in Safari öffnen. „Teilen“ und „Zum Home-Bildschirm“ wählen. Je nach iOS-Version „Als Web-App öffnen“ aktivieren und auf „Hinzufügen“ tippen.
2. Die App vom Home-Bildschirm einmal online starten. Warten, bis unten „Offline bereit“ steht.
3. Im Flugmodus neu öffnen und würfeln. Falls iOS Websitedaten löscht, die App einmal online öffnen.

Erst die Würfelart wählen und mit Plus oder Minus die Anzahl einstellen. Mit **Mischen** weitere Typen hinzufügen. Um einen Typ zu entfernen, dessen Anzahl auf null setzen. Die markierte Würfelart bleibt beim Ausschalten von „Mischen“ erhalten. Der Bonus bleibt beim Typwechsel erhalten. Ein Tipp auf die Bonuszahl setzt sie zurück. Im Verlauf lädt ein Tipp die Auswahl für einen neuen Wurf.

## Ergebnis und Darstellung

- Für jede Seite gelten die Chancen eines ideal fairen Würfels. Web Crypto liefert die Zufallswerte. Rejection Sampling vermeidet Modulo-Verzerrung. Für W100 zählt Gold als Zehner, Türkis als Einer. 00 und 0 ergeben 100.
- Ein Worker berechnet die Bewegung der konvexen Körper mit Cannon-es, einschließlich Drehung, Schwerkraft, Reibung, Tischrändern und gegenseitigen Stößen. Verkeilte Würfel rollen auf eine Fläche aus. Gestapelte Würfel rücken zur besseren Lesbarkeit auseinander.
- Vor der Wiedergabe richtet die App die Beschriftung mit einer Symmetrie des Körpers am bereits gezogenen Wert aus. Pro Wurf bleiben alle Beschriftungen fest. Die Darstellung projiziert die gedrehten 3D-Flächen auf Canvas. Der W4 zeigt das Ergebnis an der Spitze.
- „Sofort würfeln“, die Systemeinstellung für reduzierte Bewegung und ein Ausfall des Workers überspringen die Animation. Das Ergebnis bleibt gleich.
- Die letzten 20 Würfe bleiben lokal auf dem Gerät. Kein Account, kein App-Backend, keine Analyse-Skripte. Das Hosting läuft über GitHub Pages.

## Entwicklung

Node.js 24 und npm. Der Quellcode nutzt TypeScript, React, Vite und Cannon-es.

```sh
npm ci
npm test
npm run build
npm run preview
```

Der Service Worker läuft im Produktionsbuild unter HTTPS oder auf localhost. Für die Entwicklung ohne Cache dient `npm run dev`. Der Build erzeugt `dist/sw.js` aus der vollständigen Dateiliste, einschließlich des Physik-Workers. Eine neue Version wird nach erfolgreichem Caching und Schließen der offenen App-Fenster aktiv.

Die GitHub-Action testet Pull Requests und veröffentlicht nach bestandenem Test und Build den Inhalt von `dist/` bei Änderungen auf `main`. In den Repository-Einstellungen ist **Pages → GitHub Actions** die Quelle. Die verwendeten Open-Source-Lizenzen stehen in [THIRD-PARTY-NOTICES.txt](public/THIRD-PARTY-NOTICES.txt).

Der zusätzliche WebKit-Test läuft in der CI mit mobiler Bildschirmgröße. Nach einem ersten Wurf stoppt er den lokalen Testserver. Anschließend öffnet er die App erneut, würfelt einen W100 und einen Mischwurf mit 3D-Physik und prüft den Verlauf. Für den lokalen Test nach dem Build zuerst `npx playwright install --with-deps webkit` und dann `npm run test:webkit` ausführen.
