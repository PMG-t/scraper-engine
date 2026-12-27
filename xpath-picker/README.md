# XPath Mapper

Estensione Chrome Manifest V3 indipendente per mappare le pagine web e produrre configurazioni XPath per scraper-engine.

## Installazione

1. Estrai la cartella `xpath-picker` dall'archivio ZIP.
2. In Chrome (116 o successivo), apri `chrome://extensions`.
3. Attiva **Modalità sviluppatore**.
4. Premi **Carica estensione non pacchettizzata** e scegli la cartella che contiene `manifest.json`.
5. Apri una pagina HTTP/HTTPS, clicca l'icona XPath Mapper nella toolbar o nel menu Estensioni.

## Utilizzo

- Attiva **Seleziona elementi** e clicca un elemento della pagina. Clicca altri elementi per selezionare più esempi; clicca di nuovo un esempio per rimuoverlo. Finché la selezione è attiva, i click intercettati non navigano. Esc termina la modalità di selezione.
- Gli esempi sono evidenziati in blu, l'elemento sotto il mouse in arancione. Il pannello propone XPath verificati sul DOM, con numero di match. Con più esempi parte dal più profondo antenato comune e costruisce percorsi strutturali con `child::tag`, `child::*` e, quando necessari, indici. Ordina i suggerimenti per corrispondenze extra (zero prima), poi privilegia la struttura rispetto alle classi. Le alternative più ampie e l'unione esatta rimangono disponibili.
- Scegli un XPath o modificalo nel campo. La verifica evidenzia in verde le corrispondenze aggiuntive e mostra fino a 10 contenuti di anteprima.
- Assegna una label, opzionalmente un gruppo (anche annidato, ad esempio `catalog.products`). Salva. La selezione corrente viene svuotata per passare alla prossima mappatura; il gruppo rimane.
- Per navigare su altre pagine, termina la modalità di selezione. Le mappature salvate rimangono in Chrome. Puoi modificarle/rimuoverle in qualsiasi momento.
- Esporta o copia il JSON della configurazione.

## Formato JSON

```json
{
  "catalog": {
    "product_title": "//article//h2",
    "product_price": "//article//span[contains(concat(' ', normalize-space(@class), ' '), ' price ')]",
    "next_page": "//button[@aria-label='Next']"
  },
  "product_detail": {
    "description": "//*[@id='description']"
  }
}
```

Uso con scraper-engine:

```python
from scraper_engine.config import XPATHS
from scraper_engine.core.actions.shortcuts import read

XPATHS.from_json("xpaths.json")
action = read(XPATHS.catalog.product_title, is_multiple=True)
```

## Architettura

- `xpath.js`: generazione e ranking di XPath 1.0; selettori per tag, ID, attributi, classi, ancore strutturali, percorso assoluto e unione esatta. Nessuna dipendenza dalle API Chrome. Lo stesso file viene caricato da Scraper Studio; non serve un secondo generatore.
- `content.js`: cattura degli eventi, selezione, overlay, verifica con `document.evaluate`.
- `panel.html/css/js`: pannello laterale, editor di XPath, persistenza e gestione della configurazione.
- `config.js`: validazione label/gruppi compatibili con gli attributi Python, gestione conflitti, serializzazione.
- `background.js`: apertura del pannello laterale.

Nessun servizio remoto, nessuna telemetria, nessuna dipendenza o compilazione richiesta. Gli accessi alle pagine HTTP/HTTPS sono necessari per la selezione, ma i click sono intercettati solo durante la modalità di selezione. Le mappature sono salvate in chrome.storage.local, non inviate a server.

## Test

```bash
node tests/test.cjs
```

Il test richiede Node.js, Python 3 e lxml (usa un DOM simulato e un valutatore XPath reale per testare la logica su una fixture). Per una prova manuale nel browser, servi la cartella tests come HTTP e apri fixture.html:

```bash
python3 -m http.server 8000 -d tests
```

Visita http://localhost:8000/fixture.html e seleziona due titoli di prodotti: verifica che il primo suggerimento trovi esattamente i due titoli selezionati; scegli una alternativa strutturale con un extra per includere anche il terzo. Prova il salvataggio, ricarica la pagina, esporta JSON.

## Limiti della versione 0.1

- Supporta il DOM del documento principale delle pagine HTTP/HTTPS; iframe, Shadow DOM e pagine interne Chrome non sono supportati.
- La generalizzazione è euristica, non semantica: verifica sempre i match. La pagina può cambiare e rendere instabili i selettori.
- La verifica conta tutti i match, ma l'overlay è limitato ai primi 600 per contenere il costo di rendering.
- Se il sito sostituisce un elemento selezionato, la selezione di quel nodo viene rimossa.
- I selettori restituiscono elementi (non nodi testo, attributi o valori scalari).
