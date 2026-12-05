# Carousel Drafts – Anleitung

**Was der Planer macht:** Für **bis zu 10 eigene Accounts** (S1 bis S10) nimmt er zu festen Uhrzeiten den nächsten noch nicht geposteten Beitrag und schickt ihn als **Entwurf in die TikTok-Inbox** des jeweiligen Kontos. Du bekommst in der TikTok-App eine Benachrichtigung, tippst drauf, **wählst einen Sound**, prüfst alles und postest selbst. Nichts geht ohne dich online.

**Steuerzentrale:** Unter `https://DEINNAME.github.io/carousel-drafts/` hast du eine Webseite, über die du alles bedienst: Accounts an/aus, Bilder hochladen, Captions ändern, Uhrzeiten einstellen, TikTok verbinden und sofort einen Entwurf senden. Wie du sie einmalig freischaltest, steht in **Teil G**.

Alle 10 Accounts sind gleich aufgebaut und leer. Du bestimmst pro Account selbst:

- **welche Bilder** gepostet werden (Ordner `docs/S1/posts/`, `docs/S2/posts/` …),
- **wann und wie oft** (Uhrzeiten),
- **wie die Captions klingen** (Stil, Sprache, feste Hashtags) und ob sie als KI-Inhalt gekennzeichnet werden.

Das alles steht in der Datei `planner/accounts.json`. Am Anfang ist nur **S1** eingeschaltet.

**Satisfying-Karussells:** Die 90 Luftpolster/Pop-it/Seife-Sets liegen als eigenes Paket `satisfying_karussells.zip` bei, schon fertig mit Captions. Entpacken und die 90 Ordner in den `posts`-Ordner des Accounts legen, auf dem sie laufen sollen (z. B. `docs/S1/posts/`).

**Account einschalten (z. B. S2):** In `planner/accounts.json` bei `S2` `"enabled": true` setzen und bei `name` eintragen, welches Konto das ist. Konto bei TikTok als Target user hinzufügen, verbinden (Teil C, Schritte 3–4) und Bilder in `docs/S2/posts/` legen.

**Wichtig:** Jeder Account braucht **eigenen Inhalt**. Wenn mehrere Konten dieselben oder sehr ähnliche Bilder posten, wertet TikTok das als Spam und kann die Reichweite drosseln oder Konten sperren. Der Planer prüft das: Liegt ein Bild schon bei einem anderen Account, lädt er es dort nicht hoch.

- Was schon hochgeladen wurde, steht pro Account in `state/<account>/posted.json`.
- Der Planer läuft kostenlos auf GitHub. Dein PC muss nicht an sein.

Warum Entwurf statt direkt posten? Über die offizielle TikTok-Schnittstelle kann man **keinen bestimmten Sound** auswählen. Im Entwurf wählst du ihn in der App selbst. Für TikTok Shop ist das sogar besser: Ein Business-Konto zeigt dir dort nur Sounds aus der **Commercial Music Library**, die du werblich nutzen darfst.

Einmalige Einrichtung: ca. 30–45 Minuten. Du brauchst einen PC mit Browser und dein Handy mit TikTok.

---

## Teil A: GitHub (Speicherplatz + Zeitplan)

1. Erstelle ein kostenloses Konto auf **github.com** (falls noch nicht vorhanden). Merke dir deinen Benutzernamen, im Folgenden `DEINNAME`.
2. Lade **GitHub Desktop** herunter (desktop.github.com) und melde dich dort an.
3. Entpacke `carousel-drafts.zip`. In GitHub Desktop: **File → Add local repository →** den Ordner `carousel-drafts` wählen → auf „create a repository“ klicken → **Create repository** → oben **Publish repository**.
   - Wichtig: Haken bei **„Keep this code private“ entfernen** (muss öffentlich sein, damit TikTok die Bilder abholen kann; deine Zugangsdaten bleiben trotzdem geheim).
4. Auf github.com dein Repo `carousel-drafts` öffnen → **Settings → Pages** → bei „Branch“ **main** und Ordner **/docs** wählen → **Save**.
5. Nach 1–2 Minuten muss `https://DEINNAME.github.io/carousel-drafts/` eine kleine Seite „Carousel Drafts“ zeigen. Diese Adresse brauchst du gleich mehrmals.

(Alternative: Wenn du GitHub mit Claude verbindest, kann ich Teil A für dich erledigen.)

## Teil B: TikTok-Developer-App anlegen

1. Gehe auf **developers.tiktok.com** und melde dich an (mit deinem TikTok-Konto oder E-Mail).
2. Oben rechts auf dein Profil → **Manage apps → Connect an app**. Als Besitzer darfst du dein persönliches Konto wählen.
3. **Basic information** ausfüllen:
   - App icon: `app_icon_1024.png` (liegt neben der Zip-Datei)
   - App name: `Carousel Drafts`
   - Category: z. B. „Photo & Video“ oder „Utilities“
   - Description: `Private tool that uploads my own photo carousels as drafts to my TikTok inbox for review.`
   - Terms of Service URL: `https://DEINNAME.github.io/carousel-drafts/terms.html`
   - Privacy Policy URL: `https://DEINNAME.github.io/carousel-drafts/privacy.html`
   - Platforms: **Web** anhaken, Website URL: `https://DEINNAME.github.io/carousel-drafts/`
4. Oben von „Production“ auf **Sandbox** umschalten und eine Sandbox anlegen (Name egal). Alles Weitere machst du in der Sandbox. Damit brauchst du **keine Prüfung durch TikTok**.
5. **Add products**:
   - **Login Kit** hinzufügen → bei Redirect URI (Web) eintragen: `https://DEINNAME.github.io/carousel-drafts/callback.html`
   - **Content Posting API** hinzufügen. „Direct Post“ musst du **nicht** einschalten.
6. Bei **Scopes** müssen `user.info.basic` und `video.upload` aktiv sein.
7. **URL-Adresse bestätigen** (damit TikTok die Bilder abholen darf): Im Bereich der Content Posting API bzw. unter „URL properties“ auf **Verify** → **URL prefix** wählen → `https://DEINNAME.github.io/carousel-drafts/` eintragen (mit `/` am Ende) → **Signaturdatei herunterladen**.
   - Lege diese Datei in deinen Ordner `carousel-drafts/docs/` (genau dort, nicht in einen Unterordner), dann in GitHub Desktop unten **Commit to main** und oben **Push origin**.
   - 1–2 Minuten warten, dann bei TikTok **Verify** klicken.
8. In der Sandbox bei **Target users** **jedes** TikTok-Konto hinzufügen, das du nutzen willst. Du brauchst nur **eine** Developer-App für alle Konten.
9. Kopiere dir **Client Key** und **Client Secret** (stehen oben in der App). Das Secret niemandem zeigen.

## Teil C: Planer mit deinem Konto verbinden

1. Öffne `https://DEINNAME.github.io/carousel-drafts/callback.html` und klicke **Schlüssel erzeugen**. Den Schlüssel kopieren.
2. Auf github.com im Repo: **Settings → Secrets and variables → Actions → New repository secret**. Lege drei Secrets an:
   - `TIKTOK_CLIENT_KEY` = Client Key
   - `TIKTOK_CLIENT_SECRET` = Client Secret
   - `TOKEN_KEY` = der eben erzeugte Schlüssel
3. Zurück auf der callback-Seite: Client Key einfügen → **Mit TikTok verbinden** → mit dem TikTok-Konto für **S1** einloggen → **Erlauben**. Du landest wieder auf der Seite und siehst einen **Code** → **Code kopieren**.
4. Sofort auf github.com → Reiter **Actions** (falls gefragt: Workflows aktivieren) → links **„TikTok verbinden“** → **Run workflow** → bei „Welcher Account?“ `S1` eintragen → Code einfügen → grüner Knopf. Nach ca. 30 Sekunden sollte ein grüner Haken erscheinen.
5. Für jeden weiteren Account Schritte 3–4 wiederholen (jeweils mit dem passenden Konto einloggen und den passenden Namen eintragen). Tipp: Vorher in der TikTok-Webseite (tiktok.com) abmelden oder ein privates Browserfenster nehmen, damit du dich mit dem richtigen Konto anmeldest.

## Teil D: Testen

0. Lege ein paar Bilder in `docs/S1/posts/` (oder das Satisfying-Paket) und lade sie hoch.
1. **Actions → „TikTok Entwurf hochladen“ → Run workflow**, bei Account `S1` eintragen, Haken bei **Probelauf** setzen → Start. Grüner Haken = Bilder und Texte sind ok, es wurde noch nichts hochgeladen.
2. Nochmal **Run workflow**, diesmal **ohne** Probelauf. Nach 1–2 Minuten kommt in der TikTok-App eine Benachrichtigung in der Inbox.
3. Antippen → **Sound hinzufügen** (wenn du magst, einen Trend-Sound aus der Liste) → Text prüfen → posten.

Ab jetzt läuft alles automatisch nach Zeitplan.

## Teil E: Bilder hinzufügen

Lege die Bilder in deinem Ordner `carousel-drafts` unter `docs/S1/posts/`, `docs/S2/posts/` usw. ab und lade sie hoch (GitHub Desktop: **Commit to main → Push origin**, oder auf github.com im Ordner **Add file → Upload files**).

- **Ein Bild = ein Post:** `001_strand.jpg`, dazu optional `001_strand.txt` (1. Zeile = Titel, darunter Beschreibung mit Hashtags). Ohne .txt schreibt der Planer die Caption einmalig selbst (siehe Teil F).
- **Mehrere Bilder = ein Karussell:** Unterordner, z. B. `002_kurzgeschichte/` mit `1.jpg`, `2.jpg`, `3.jpg` und optional `text.txt`.
- Der Planer geht alphabetisch vor, also Dateinamen mit Nummern beginnen (001_, 002_, …).
- Handyfotos (auch iPhone-HEIC und PNG) werden automatisch umgewandelt und verkleinert. Danach 2–3 Minuten warten, bis sie online sind.
- Sind alle Posts durch, beginnt der Account von vorne (Rotation, siehe Teil F).

---

## Teil F: Captions, Hashtags und Rotation

**Captions werden nur einmal erstellt und dann gespeichert.** Sobald du neue Bilder hochlädst, schreibt der Planer für **alle** neuen Posts eines Accounts in **einer einzigen Anfrage** je einen Hook, eine Caption und Hashtags (bei 90 Posts also 1 Anfrage, ca. 10–30 Cent). Jede Caption wird als `.txt` neben die Bilder gelegt. Danach liest der Planer nur noch aus diesem Speicher, auch in allen weiteren Rotationsrunden.

- Die Satisfying-Karussells haben ihre Captions schon dabei. Dafür ist keine Anfrage nötig.
- **Für die Anfrage brauchst du einen API-Schlüssel von Anthropic:** auf **platform.claude.com** anmelden → **API Keys → Create Key** → etwas Guthaben aufladen (5 € reichen sehr lange). Auf GitHub ein weiteres Secret anlegen: `ANTHROPIC_API_KEY` = der Schlüssel.
- **Ohne Schlüssel** nimmt der Planer `default_title` + `default_description` + `hashtags` aus `planner/accounts.json` (dann für alle Posts derselbe Text).
- **Anpassen pro Account** in `planner/accounts.json`: `stil` (z. B. `"spannend, endet mit einer Frage"`), `sprache` (`"Deutsch"`/`"Englisch"`), `hashtags` (kommen immer dazu, z. B. `["satisfying", "asmr"]`).
- Gefällt dir eine Caption nicht: `.txt` bearbeiten. Löschst du sie, wird sie beim nächsten Mal neu geschrieben.

**Rotation:** Sind alle Posts eines Accounts einmal durch, fängt der Planer automatisch wieder beim ersten an, Runde für Runde, bis du den Account stoppst (`"enabled": false`). Ausschalten pro Account mit `"rotation": false`. Tipp: Lege zwischendurch neue Posts dazu. Wenn TikTok merkt, dass exakt dieselben Bilder immer wieder kommen, bekommen die Wiederholungen meist deutlich weniger Reichweite als beim ersten Mal.

In der App bleibt nur: Entwurf öffnen, Sound wählen, Posten drücken. Den Sound kann der Planer über die offizielle Schnittstelle leider nicht setzen.

## Teil G: Steuerzentrale freischalten

1. Öffne `https://DEINNAME.github.io/carousel-drafts/`.
2. Die Seite zeigt dir, wie du einen **GitHub-Token** erstellst (Link ist dabei): Repository nur `carousel-drafts`, Rechte **Contents** und **Actions** jeweils „Read and write“.
3. Token einfügen, optional den **TikTok Client Key** dazu, **Verbinden**.

Der Token bleibt nur in deinem Browser. Auf einem anderen Gerät (z. B. Handy) machst du Schritt 1–3 dort einmal.

Was du in der Steuerzentrale kannst:
- **Übersicht:** nächster Entwurf, heute gesendet, Fortschritt jeder Runde, letzte Läufe des Planers.
- **Jetzt senden:** schickt sofort den nächsten Entwurf des Accounts.
- **Posts:** Bilder hineinziehen (als einzelne Posts oder als Karussell), Captions ansehen und ändern, Posts löschen.
- **Einstellungen pro Account:** Name, an/aus, Uhrzeiten (deutsche Zeit, Sommer/Winter automatisch), Rotation, KI-Kennzeichnung, Caption-Stil, Sprache, feste Hashtags.
- **Verbinden:** TikTok-Konto mit einem Klick verbinden. Die Steuerzentrale gibt die Freigabe automatisch an den Planer weiter, du musst keinen Code mehr kopieren.

## Teil H: Analytics und Follower-Ziel

In der Steuerzentrale oben auf **Analytics**: Follower, Likes, Aufrufe und Engagement-Rate pro Account, Follower-Verlauf, Aufrufe der letzten Posts, Top-Posts und dein **Ziel von 10.000 Followern** mit Meilensteinen (1k, 2,5k, 5k, 7,5k, 10k) und einer Schätzung, wann du es bei aktuellem Tempo erreichst. Das Ziel kannst du pro Account in den Einstellungen ändern.

Einmalig nötig, damit TikTok die Zahlen herausgibt:
1. In deiner TikTok-Developer-App (Sandbox) unter **Scopes** zusätzlich aktivieren: `user.info.profile`, `user.info.stats`, `video.list`.
2. In der Steuerzentrale jeden Account einmal **neu verbinden** (Einstellungen des Accounts → „Neu verbinden“).

Die Zahlen holt der Planer automatisch alle paar Stunden, oder sofort über „Jetzt aktualisieren“.

## Gut zu wissen

- **Entwürfe zeitnah öffnen.** TikTok erlaubt höchstens 5 offene Entwürfe pro 24 Stunden. Bei 2 pro Tag passt das, solange du sie abarbeitest.
- **Schneller oder langsamer posten:** In der Steuerzentrale unter Einstellungen des Accounts die Uhrzeiten anklicken (deutsche Zeit). Jede Uhrzeit = ein Post am Tag. **Empfehlung: höchstens 4 pro Tag und Account**, denn TikTok erlaubt nur 5 offene Entwürfe pro 24 Stunden, und zu viele Posts auf einmal drücken eher die Reichweite.
- **Account pausieren:** in der Steuerzentrale den Schalter „Account aktiv“ ausschalten.
- **Sofort einen Post schicken:** Actions → „TikTok Entwurf hochladen“ → Run workflow → Account-Name eintragen.
- **Nur bestimmte Posts:** Beim manuellen Start im Feld „Optional: nur Posts, deren Name …“ z. B. `popit` eintragen.
- **Ein Set nochmal posten:** Den Eintrag in `state/<account>/posted.json` löschen.
- **Wenn etwas schiefgeht,** schickt GitHub dir eine E-Mail, und der Lauf ist rot. Ein abgelehntes Set wird beim nächsten Lauf erneut versucht. Die Fehlermeldung im Lauf (Klick auf den roten Lauf) kannst du mir einfach schicken.
- **Fehler `unaudited_client_can_only_post_to_private_accounts`:** Solange die App nicht von TikTok geprüft ist, kann TikTok verlangen, dass dein Konto beim Hochladen auf „Privat“ steht. Dann das Konto kurz auf privat stellen, oder wir reichen die App bei TikTok zur Prüfung ein.
- **KI-Kennzeichnung:** pro Account in `planner/accounts.json` bei `is_aigc` (`true` = Posts werden als KI-generiert markiert). Für KI-erstellte Bilder einschalten.
- **Nach 365 Tagen** musst du Teil C, Schritte 3–4, pro Account einmal wiederholen.
- **Neue Inhalte** (z. B. weitere Karussell-Themen) erstelle ich dir auf Wunsch.
