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

Prerequisiti: Python 3.10+ e Chrome installato. Node.js (18+ consigliato) e npm servono una sola volta per compilare il nuovo editor CodeMirror; il backend rimane Python. Selenium Manager risolve il driver compatibile; al primo avvio può richiedere accesso a Internet. Per un binario Chrome personalizzato è possibile impostare la variabile d'ambiente `STUDIO_CHROME_BINARY`.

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
npm install
npm run build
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

## Python Notebook

Apri **Notebook** dalla barra superiore. Il modale contiene celle Python
eseguibili singolarmente (Ctrl/Cmd+Enter) o in sequenza (Run all); Shift+Enter
esegue e passa alla cella successiva. Le celle condividono un namespace, con
output di print, display, ultima espressione, eccezioni e anteprima di tabelle.
L'editor è lo stesso CodeMirror 6 dei nodi: Jedi e Ruff forniscono
completamenti, hover e warning. Usa Ctrl+Space per richiamare i suggerimenti:
`ctx.` mostra le proprietà e i metodi, `ctx.variables["` propone le chiavi
reali, `ctx.outputs["` e `ctx.node_inputs["` gli ID dei nodi, e
`ctx.by_name("` i nomi dei nodi eseguiti. Jedi usa anche i tipi Python più
comuni, i nomi del namespace attivo e le sorgenti delle celle precedenti.
L'analisi è statica (non esegue le celle); un nome definito in una cella
precedente non eseguita può comunque richiedere l'esecuzione di quella cella.
I warning vengono aggiornati quando il Context cambia; gli import non
utilizzati nella singola cella non sono segnalati perché possono servire
alle altre celle. Gli editor richiedono la build npm già prevista da Studio
(`npm install && npm run build`), altrimenti resta l'editor base.

Il notebook salva le sorgenti localmente nel browser e importa/esporta file
.ipynb v4. L'importazione non esegue codice e non ripristina gli output
precedenti. Le celle Markdown sono editabili come testo.

La sidebar Context è lo stesso inspector del dock: puoi nasconderla,
ridimensionarla e leggere le variabili durante la sperimentazione. Il notebook
utilizza **lo stesso processo Python e lo stesso worker Selenium** dei nodi.
È eseguibile quando il runtime è libero o durante Wait for Enter; Resume viene
bloccato finché la cella in corso non termina. Un comando Python bloccato non
può essere interrotto forzatamente senza interrompere il processo di Studio.

```python
ctx.variables["c"] = 1
node_outputs               # alias di ctx.outputs, per ID nodo
node_inputs                # alias di ctx.node_inputs, ultimi input risolti
node_raw                   # alias di ctx.node_raw, ultimi risultati grezzi
ctx.by_name("read_11")      # output per nome del nodo
ctx.xpath("//a")            # WebElement reali, nella pagina corrente
ctx.driver.current_url      # driver Selenium attivo (lo avvia se necessario)
ctx.scraper                 # istanza Scraper reale
```

Gli input e gli output sono gli oggetti reali dell'ultima esecuzione
completata di ogni nodo, non copie JSON. Il loro contenuto può quindi cambiare
se viene modificato in place. `ctx.inputs` resta l'input globale della pipeline.
Gli alias `driver` e `scraper` sono disponibili quando il browser è già avviato;
gli attributi su `ctx` funzionano sempre come nei nodi. Il namespace del
notebook viene rinnovato se cambia l'istanza del Context (ad esempio Run
Pipeline, Run Until o Reset); Reset namespace azzera solo i nomi locali del
notebook e non il contesto della pipeline. Il codice passa dal normale
`Runtime.code` dei nodi; quando è fermo usa i moduli, pacchetti ed eventuali
.env collegati al progetto, durante Wait for Enter conserva l'ambiente della
pipeline sospesa. Non usare codice non fidato: il notebook non è una
sandbox. Non sono supportati magic IPython o widget Jupyter.

## Runtime Context

Apri la tab **Context** nel dock inferiore a destra, accanto a Output, Raw,
Input e History. Usa i separatori e i controlli del dock per ridimensionarlo
o minimizzarlo. Le
sezioni Variables, Outputs, Inputs, Loop e History mostrano snapshot del
contesto reale dopo ogni nodo e durante Wait for Enter. I tipi Python sono
mantenuti nell’anteprima; set e tuple sono mostrati come array nell’anteprima
JSON ma non trasformati nel runtime.

Aggiungi, modifica o elimina variabili principali di `ctx.variables` quando
il runtime è fermo o in pausa. Outputs, Inputs, Loop e History sono di sola
lettura. I valori complessi, ciclici o troncati non possono essere modificati
via JSON, per evitare perdita di dati; è comunque possibile eliminarli
esplicitamente. La scheda Loop mostra i frame attivi o il checkpoint di Run
Until. Le referenze usano gli ID reali dei nodi.

Il pannello non esegue Python e non interroga il DOM: legge snapshot limitati
a 60 figli per collezione, 120 radici per sezione e le ultime 15 voci per
cronologia. Le modifiche non cambiano la pipeline JSON. Run Node e Run From
mantengono il contesto, mentre Run Pipeline e Run Until ne creano uno nuovo,
come prima. Non inserire né restituire credenziali nel context se non vuoi
che compaiano nell’inspector.

## Editor Python espanso

Apri il modale di Pre-input, Pre-output, Condition, Iterable o Python operation: la sidebar Context mostra lo stesso contesto runtime del notebook e del dock. Puoi nasconderla con il pulsante Context, ridimensionarla trascinando il separatore e consultare variabili, input, output e history senza eseguire il nodo. Il pannello torna nel dock quando chiudi il modale.

## Canvas

- Sul fondo del canvas, fai **doppio clic tenendo premuto il secondo clic e trascina** per spostare il canvas (pan).
- Con **Shift + doppio clic**, tieni premuto il secondo clic e trascina per disegnare un riquadro: i nodi toccati si aggiungono alla selezione. Con **Shift + Ctrl/Cmd** alterni la selezione dei nodi inclusi. Funzionano anche Shift/Ctrl/Cmd + clic sui nodi.
- Trascina un nodo selezionato per spostare l'intera selezione, mantenendo le posizioni relative. I macro-nodi chiusi si comportano come un blocco.
- Usa il cestino o **Canc/Backspace** quando il canvas ha il focus per eliminare i nodi selezionati (con conferma per più nodi). I collegamenti e riferimenti ai nodi rimossi vengono puliti. **Ctrl/Cmd+A** seleziona tutto; clic sullo sfondo deseleziona.
- Il tasto centrale del mouse continua a fare pan direttamente. Per compatibilità con i touchpad che non espongono entrambi i tap al browser, anche un trascinamento effettivo sullo sfondo avvia il pan, oppure il riquadro con Shift; il puntatore sui nodi si comporta come prima.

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


## Python Modules e IDE

Dopo aver aggiornato una precedente versione di Studio, esegui nella directory
`scraper-studio` (con la virtualenv attiva):

```bash
python -m pip install -r requirements.txt
npm install
npm run build
python -m studio
```

Il bundle JavaScript viene servito da Studio in locale. Serve Node.js soltanto
per il build; una volta installate le dipendenze, editor e analisi funzionano
offline. Se il bundle non è presente, resta disponibile l'editor nativo di base.

### Moduli associati al progetto

Apri **Modules** nella barra superiore:

- **File .py**: scegli più file; sono salvati come sorgenti nel progetto JSON.
- **Cartella**: seleziona la directory contenitore (es. `modules/`).
  Studio importa ricorsivamente i .py e conserva i percorsi relativi.
  Se la cartella selezionata ha un `__init__.py` alla radice, conserva anche
  il nome del package.
- **Collega cartella locale**: inserisci il percorso assoluto della directory
  che aggiungeresti normalmente a `sys.path`. I file restano sul disco e
  vengono letti dalla posizione originale. I percorsi collegati salvati nel JSON
  devono esistere anche sulla macchina destinazione; non sono file incorporati.
- Seleziona un file nella lista per editarlo, oppure importa di nuovo lo stesso
  percorso per sostituirlo. Usa × per rimuovere un file o scollegare una directory.

Esempio (selezionando la directory contenitore `modules/`):

```text
modules/
  utils.py
  parsers/
    __init__.py
    instagram.py
```

In qualunque nodo Python, hook, condizione o iterabile:

```python
from utils import clean_text
from parsers.instagram import extract_links

def pre_output(result):
    return [clean_text(item) for item in extract_links(result)]
```

I moduli sono condivisi tra i nodi durante lo stesso comando di esecuzione,
anche durante loop, Procedure e Wait for Enter. Ad ogni Run/Run Node/Run From
vengono importati di nuovo; non usare i globali dei moduli come sostituto di
`ctx.variables` per dati che devono sopravvivere a comandi di debug distinti.
Le librerie di terze parti vanno installate nella stessa virtualenv.
Il runtime non sovrascrive i moduli standard o già caricati con lo stesso nome.

Il JSON conserva `pythonModules: {"files": [...], "roots": [...]}`. Le pipeline
precedenti continuano ad aprirsi senza moduli. Import as macro unisce i moduli:
file uguali sono deduplicati, file con lo stesso percorso e contenuto diverso
generano un conflitto da risolvere esplicitamente. I file incorporati sono
limitati a 400 file / 1.5 MB di sorgente UTF-8; per progetti grandi e risorse
non Python usa una directory collegata.

### Editor

CodeMirror 6 offre un parser Python (incluse interpolazioni delle f-string),
undo/redo, ricerca (Ctrl/Cmd+F), gestione delle parentesi, indentazione a quattro
spazi, numerazione delle righe, completamento automatico (Ctrl+Space) e tooltip.
La diagnostica è statica: il compilatore Python individua gli errori sintattici,
Ruff le variabili non definite, import/variabili inutilizzati e ridefinizioni.
Jedi suggerisce le funzioni dei moduli incorporati e collegati; il codice dinamico
o gli oggetti Selenium non sempre possono essere inferiti senza annotazioni.
L'editor non esegue sorgenti durante l'analisi e non blocca Selenium.
Le nuove dipendenze si installano nella virtualenv; senza Ruff restano gli
errori sintattici, ma non i warning. Esegui solamente codice e moduli fidati.


### Install package (editable)

Per un progetto installabile (directory con `pyproject.toml` o `setup.py`), usa
**Modules → Install package** e inserisci la sua directory assoluta. Dopo la
conferma Studio esegue l'equivalente di:

```bash
python -m pip install -e /percorso/data-collector
```

L'installazione avviene nella stessa virtualenv in cui gira Studio, non in una
virtualenv separata. Il package e le sue dipendenze devono essere compatibili con
Studio. Controlla l'output pip nel pannello Modules. Al termine (anche in caso di
installazione parzialmente fallita) riavvia Studio da terminale, poi ricarica
l'interfaccia. Studio impedisce nuove esecuzioni finché il backend non è stato
riavviato. L'installazione è sempre un'azione esplicita: aprire o importare un
progetto non esegue pip. Se un riferimento non è installato, Studio chiede di
installarlo prima di eseguire.

I riferimenti alle directory e gli stati dei package sono separati: il JSON salva
solo le directory, mentre lo stato e la versione vengono rilevati localmente
dai metadati di installazione editable. Rimuovere il riferimento non disinstalla
il package (la virtualenv è condivisa). Jedi include i layout comuni flat e
`src/` per il completamento. Le modifiche al sorgente editable non richiedono
reinstallazione; per dipendenze o moduli già caricati prima del comando, può
essere necessario un riavvio.

### File .env

Il pulsante **.env** è disponibile per ogni file incorporato, gruppo di file
importati, cartella collegata e package installabile. Inserisci il percorso
assoluto del file, oppure lascia vuoto per rimuovere l'associazione. Studio
conserva solo il percorso locale e lo valida; il contenuto non viene copiato
nel JSON, nel payload dell'editor o nell'output di installazione da Studio.

Prima di ogni esecuzione fidata Studio legge i file .env associati, deduplicando
i percorsi identici. Le variabili sono accessibili a tutti i nodi e moduli tramite
`os.getenv` e `os.environ`, comprese quelle lette durante l'import. Un singolo
interprete non può avere variabili di processo diverse per ogni modulo: se due
file assegnano valori differenti alla stessa chiave, Studio rifiuta l'esecuzione
con un errore che indica la chiave, non i valori. I valori associati prevalgono
temporaneamente sull'ambiente ereditato; dopo il comando, anche in caso di
errore o Stop, Studio ripristina le variabili che ha caricato. Non sono caricati
durante pip o analisi statica. Naturalmente codice Python fidato e processi
avviati dai nodi possono leggere queste variabili: non stampare o restituire
credenziali negli output della pipeline.

I file .env e i percorsi dei package restano riferimenti alla macchina locale.
L'import di macro-nodi unisce i riferimenti e rifiuta associazioni .env divergenti
per lo stesso asset. La rimozione dell'asset rimuove anche l'associazione.
