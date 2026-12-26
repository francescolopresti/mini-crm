# Mini CRM

CRM semplice per piccole aziende: contatti, potenziali clienti, trattative, preventivi in PDF, follow-up e vendite.
Webapp installabile (PWA) e app Android con lo stesso account e gli stessi dati, sincronizzati in tempo reale.

- **Webapp**: <https://francescolopresti.github.io/mini-crm/>
- **APK Android**: [ultima versione](https://github.com/francescolopresti/mini-crm/releases/latest/download/Mini-CRM.apk)

In questo repository c'è solo il codice: i dati dei clienti stanno su Firestore, in un data center europeo.

## Sicurezza

| Rischio | Misura |
|---|---|
| Accesso non autorizzato | Solo email e password, con email verificata. Password di almeno 12 caratteri, confrontate con le violazioni note (Have I Been Pwned, si inviano solo 5 caratteri dell'hash). Blocco dei tentativi ripetuti gestito da Firebase Auth. |
| Un'azienda che vede i dati di un'altra | Isolamento applicato dal server con `firestore.rules`, non dall'interfaccia. |
| Abusi interni | Tre ruoli (amministratore, operatore, sola lettura). Il ruolo non si può cambiare da soli. Registro attività non modificabile. |
| Inviti rubati | Validi 7 giorni, una volta sola e solo per l'email verificata a cui sono intestati. |
| XSS | Nessun `innerHTML`, Content Security Policy senza script in linea né domini esterni, font e librerie inclusi nell'app. |
| Dispositivo condiviso o perso | Dati solo in memoria e uscita dopo 30 minuti di inattività, salvo scelta di “Resta connesso”. All'uscita la copia locale viene cancellata. |
| CSV malevoli | Le formule vengono neutralizzate nei file esportati. |
| APK | Versione di rilascio, senza debug, backup di sistema e traffico in chiaro disattivati. |
| Catena di fornitura | `package-lock.json`, `npm audit` e azioni GitHub fissate per commit. Senza test superati non si pubblica. |

Limiti da conoscere:
- I dati sono cifrati in transito e a riposo da Google, ma **non** end-to-end: chi amministra il progetto Firebase può leggerli.
- Non c'è la verifica in due passaggi: richiede il passaggio a Identity Platform.
- GitHub Pages non permette intestazioni HTTP personalizzate e condivide il dominio `francescolopresti.github.io` con le altre app dello stesso account. Per un uso commerciale conviene un dominio dedicato.

## GDPR
Chi usa il CRM è titolare dei dati dei propri clienti. L'app aiuta con: consenso alle comunicazioni per ogni contatto, esportazione, eliminazione dei contatti, eliminazione dell'account e dell'azienda. Informativa e registro dei trattamenti restano a carico di chi la usa.

## Pubblicazione
Ogni modifica a `main` avvia `.github/workflows/pubblica.yml`: test, test delle regole di sicurezza sull'emulatore, webapp su Pages, APK nelle Releases.
`firestore.rules` va invece pubblicato a mano: console Firebase → Firestore → Regole.

### Firma dell'APK
Senza una chiave stabile ogni APK ha una firma diversa: per aggiornare bisogna disinstallare la versione precedente (i dati sono online, non si perdono). Per aggiornamenti normali crea una chiave una volta sola e conservala fuori dal repository:

```bash
keytool -genkeypair -keystore minicrm.jks -alias minicrm -keyalg RSA -keysize 4096 -validity 10000 -dname "CN=Mini CRM"
base64 -w0 minicrm.jks
```

Poi in *Settings → Secrets and variables → Actions* aggiungi `KEYSTORE_BASE64` (il testo ottenuto) e `KEYSTORE_PASSWORD`.

## Sviluppo
```bash
npm ci
npm test            # logica
npm run test:rules  # regole di sicurezza (serve firebase-tools e Java 25)
npm run test:e2e    # percorso completo sugli emulatori, con due dispositivi e un collega
npm run build       # genera dist/
npm run demo        # genera demo/, con dati finti e senza rete
```
