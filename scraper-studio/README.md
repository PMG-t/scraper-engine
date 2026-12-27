# Scraper Studio

IDE visuale locale per **Scraper Engine** e **XPath Mapper**. È una prima implementazione funzionante del modello a nodi: il grafo viene interpretato in Python, non simulato in JavaScript.

## Installazione

Inserire la cartella alla radice del repository, senza modificare gli altri progetti:

```text
scraper-engine/
├── src/scraper_engine/
├── xpath-picker/
│   └── xpath.js
├── scraper-studio/
│   ├── studio/
│   ├── examples/
│   ├── tests/
│   ├── requirements.txt
│   └── README.md
└── setup.py
```

Prerequisiti: Python 3.10+ e Chrome installato. Selenium Manager risolve il driver compatibile; al primo avvio può richiedere accesso a Internet. Per un binario Chrome personalizzato è possibile impostare la variabile d'ambiente `STUDIO_CHROME_BINARY`.

Dalla radice del repository:

```bash
cd scraper-studio
python -m venv .venv
```

Attiva l'ambiente:

- macOS/Linux: `source .venv/bin/activate`
- Windows PowerShell: `.\.venv\Scripts\Activate.ps1`

```bash
python -m pip install -r requirements.txt
python -m studio
```

L'applicazione si apre su **http://127.0.0.1:8765**. Il backend importa direttamente la versione del motore presente in `../src/scraper_engine/`; non è necessario installare due copie del motore.

Opzioni:

```bash
python -m studio --port 8080
python -m studio --headless --no-open
```

Chrome viene avviato soltanto quando necessario. Il browser gestito da Selenium è una sessione separata e non usa il profilo abituale dell'utente. Il backend è solo locale.

## Prima prova

1. Lascia selezionato **Pagination · If** in alto.
2. Premi **Run pipeline** e conferma l'esecuzione di codice locale fidato.
3. Il motore apre la pagina locale reale `/fixtures/catalog.html`, legge tre prodotti, verifica che Next page sia abilitato, avanza, legge il quarto prodotto e termina.
4. Seleziona `end` per vedere tutti e quattro i risultati.
5. Seleziona `read_products` e apri **History** per distinguere le due esecuzioni.
6. Prova gli altri esempi **Pagination · While** e **Products · For Each**.

Le fixture sono vere pagine HTML servite dal backend e visitate da Selenium, non un browser finto. Puoi sostituire l'URL del nodo Open page con qualunque URL HTTP(S) consentito dal sito.

## Canvas

- Aggiungere nodi dalla palette con click o drag/drop; spostarli, zoomare e fare pan.
- Porte grigie: **control flow**. Porte viola: **data flow**.
- Cliccare una porta di output, poi quella di input. Per data flow scegliere il campo di destinazione; in alternativa usare la tab Input del destinatario.
- If ha uscite **True/False**. While e For Each hanno **Body/Done**. Il body deve ritornare al nodo loop, esplicitamente, oppure terminare con Break/Continue.
- Il nodo Entry è il punto di partenza. Ogni porta di controllo può avere una sola connessione; le diramazioni esplicite richiedono un nodo If.
- I nodi Procedure contengono sottografi: selezionare la procedura e premere **Apri sottografo**. I parametri della procedura sono disponibili come `input.nome_campo` nel sottografo. In assenza di End, il risultato della procedura è un dizionario dei risultati dei suoi nodi, per nome.
- I nodi `Iterated` sono esposti come loop strutturati analoghi a For Each.
- Autosave in localStorage. **Salva JSON** esporta il progetto (layout, grafo, codice, schemi, XPath, input); il pulsante di apertura carica un JSON. Gli esempi sono anche in `examples/`.

## Browser e XPath Picker

Il pannello Browser mostra uno **snapshot aggiornato della stessa sessione Chrome** utilizzata dal motore, non un iframe.

- Aprire URL, navigare nella finestra Chrome o cliccare/scorrere lo snapshot. La finestra Chrome resta disponibile per interazioni complete (input, login autorizzati, finestre, ecc.).
- **Pick XPath** in un nodo: selezionare più elementi direttamente nella vista o nella finestra Chrome. I suggerimenti e i conteggi sono calcolati dal vero `../xpath-picker/xpath.js`, iniettato nel DOM dal bridge locale. Scegliere uno dei suggerimenti per assegnarlo al nodo.
- **Verifica XPath** valuta il selettore nel DOM reale e mostra i match.
- Il pulsante di import XPath sulla barra superiore legge il JSON esportato dall'estensione XPath Mapper; le label annidate diventano un menu nel campo Target XPath.
- Sync aggiorna manualmente lo snapshot, mentre la vista si aggiorna automaticamente quando il runtime è libero e dopo le operazioni.
- Non è richiesto installare l'estensione in Chrome per il picker integrato: si riutilizza direttamente il suo algoritmo. L'estensione Chrome separata rimane utilizzabile e i suoi JSON sono importabili.

## Contratti dati

Ogni nodo possiede uno schema di input e output. I tipi supportati includono `str`, `int`, `float`, `bool`, `list`, `list[str]`, `list[dict]`, `dict`, `WebElement`, `list[WebElement]`, `None` e `any`; il suffisso `?` rende opzionale un tipo. Gli input manuali numerici, liste, dizionari e booleani vengono interpretati come valori Python.

Le sorgenti sono:
- Manuale;
- `node_02.output` per l'output completo;
- `node_02.output.records.0.name` per field/index di un risultato;
- `loop.item` / `loop.index` o `loop.<nome_variabile>`;
- `input.campo` per input di progetto/procedura;
- `variables.campo` per variabili condivise in una sessione.

Con un unico campo output chiamato `result`, il risultato resta il valore stesso. Con più campi nominati (o un singolo campo nominato diversamente), il risultato deve essere un dizionario e viene validato/proiettato secondo lo schema.

Input, raw, output finale e history sono ispezionabili separatamente. Gli oggetti Python reali restano nel backend; per esempio un WebElement non diventa una stringa JSON solamente perché compare nella UI. Per estrarre WebElement usare Return value → element, oppure For Each → XPath / Selenium WebElements.

### Hook Python

Ogni nodo esegue nell'ordine: risoluzione e controllo degli input, pre-input, operazione, pre-output, validazione dell'output.

```python
def pre_input(inputs, ctx):
    inputs["xpath"] = inputs["xpath"].strip()
    return inputs
```

```python
def pre_output(result, ctx):
    return [{"title": item.strip()} for item in result]
```

Un nodo Python può definire:

```python
def run(inputs, ctx):
    return {"title": inputs["product"].text, "index": ctx.loop.index}
```

Per una condizione programmatica:

```python
def condition(ctx, inputs):
    return ctx.exists(inputs["xpath"], enabled=True)
```

Per un iterabile programmatico:

```python
def iterable(ctx, inputs):
    return (x for x in inputs["items"] if x)
```

`ctx` espone `driver`, `scraper`, `outputs` (per ID), `by_name(name)`, `history`, `variables`, `inputs`, `loop`, `xpath(expression)` ed `exists(xpath, enabled=False)`. Le firme possono omettere ctx o gli argomenti non necessari; mantenere i nomi degli argomenti mostrati.

**Sicurezza:** il codice Python personalizzato non è sandboxato. Può leggere/scrivere file, usare rete e invocare processi. Eseguire esclusivamente pipeline di propria creazione o fidate. L'interfaccia chiede conferma prima della prima esecuzione e dopo l'editing del codice/import. Non esporre il backend in rete.

## Esecuzione / debug

- **Run pipeline:** esegue il grafo corrente dall'Entry.
- **Run until:** esegue dall'Entry fino alla prima visita del nodo selezionato; preserva la sessione browser. Se il ramo non raggiunge il nodo, segnala l'errore.
- **Run node:** esegue un nodo nella sessione attuale, usando gli output disponibili e il contesto dell'ultima esecuzione del nodo/ultimo Run until. Su un loop mostra una preview dell'iterabile/condizione, non esegue il body.
- **Stop:** richiesta cooperativa fra i nodi. Non può interrompere all'istante una funzione Python arbitraria bloccata o una chiamata Selenium.
- Il limite di esecuzione globale è 10.000 step, oltre al limite di iterazioni specifico del loop; i loop infiniti sono segnalati.
- Gli output di End possono raccogliere tutte le esecuzioni di un nodo specifico (ad esempio tutte le pagine di Read).

## Struttura tecnica

```text
studio/
  __main__.py       avvio server locale
  server.py         API FastAPI, worker Selenium unico, log e snapshot
  runtime.py        interprete grafo, Python hooks, contratti, scopes
  browser.py        adapter Scraper/Action/shortcuts del repository
  picker_bridge.js  connessione al generatore XPath del progetto
  static/
    index.html
    studio.css
    studio.js       UI del mockup evoluta in editor reale
    fixtures/       pagine web locali per prove riproducibili
examples/           tre pipeline JSON
tests/              test runtime, HTTP, bootstrap e smoke test Chrome
```

Il frontend è JavaScript nativo, senza compilazione Node/npm. Il backend Python usa FastAPI; l'API di loopback richiede un token di sessione. Il runtime e le operazioni browser sono eseguiti su un unico worker, per evitare accessi concorrenti al driver.

## Test

```bash
python -m pip install -r requirements-dev.txt
python -m unittest discover -s tests -v
node tests/test_frontend.cjs
```

Questi test coprono l'interprete usando un browser test double, le API, il bootstrap JS e la struttura dei sottografi. Il test JavaScript non è un test visuale di Chrome.

Smoke test reale (richiede Chrome/Selenium installati, cartella nello stesso repo, porta 8766 libera):

```bash
python tests/smoke_browser.py
```

Controlla la paginazione vera, l'output finale, uno screenshot e la validazione XPath sul DOM. **Non è stato possibile eseguirlo nell'ambiente di preparazione, privo di Selenium e Chrome eseguibile.**

## Limiti della versione 0.1

- Vista browser basata su screenshot e comandi di base, non un embedded browser completo. Per interazioni avanzate usare la vera finestra Chrome.
- Picker del documento principale: iframe e Shadow DOM non supportati.
- Esecuzione seriale su una sessione Selenium. Nessun sistema di distribuzione worker, scheduler o sandbox Python.
- I WebElement possono diventare stale dopo navigazione/rerender; riacquisirli o memorizzare identificatori stabili.
- Il grafo visivo consente nested Procedure e cicli; il runtime estende il motore originale con il flusso di controllo, riusando Action e Operation per le azioni browser. Non è ancora un compilatore che esporta sorgenti Python stand-alone.
- La vista e il picker live devono essere collaudati con un Chrome reale sul computer dell'utente.
