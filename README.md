# FolioPress — Lecteur de presse anglophone EN → FR pour tablettes E-Ink BOOX

**FolioPress** est une Progressive Web App (PWA) légère, installable, 100 % hors-ligne et sans dépendance externe, conçue sur mesure pour les tablettes e-ink **BOOX sous Android** (écrans couleur **Kaleido 3** ~10 pouces et mode **Noir & Blanc pur**).

---

## Points forts E-Ink & Linguistiques

- **Zero-Flicker intégral** : aucune animation CSS, aucune `transition`, aucun `box-shadow`, aucun dégradé, aucun flou (`backdrop-filter`) et aucun spinner animé.
- **Contraste maximal & Couleur Kaleido 3** : fond blanc pur `#FFFFFF`, encre noire `#000000`, bordures nettes `1.5px`, surlignages pastel lisibles (`#FFF3A3` Vocabulaire, `#CCE8FF` Idiome / Phrasal verb, `#D3F8D3` Connecteur / Tournure journalistique) + **mode Noir & Blanc pur** (soulignements pleins, tiretés ou encadrés nets).
- **Pagination DOM réelle (Zéro Scroll)** : découpage exact ligne par ligne sans jamais couper une ligne verticalement ; recalcul automatique en conservant la position de lecture (changement de police, interligne, marges ou rotation portrait/paysage).
- **Tap-to-Select calibré anglais** : 1 tap sur un mot (gère contractions, apostrophes, traits d'union) ; 2e tap dans la même phrase pour étendre à toute l'expression (*phrasal verbs*, collocations). Bandeau inférieur à hauteur strictement constante (zéro pop-up flottante).
- **Traduction contextuelle EN → FR (100 % client)** : Google Gemini API ou endpoint compatible OpenAI (clé en `localStorage`, prompt presse JSON structuré `traduction_fr`, `forme_canonique`, `nuance`) + secours gratuit sans clé (MyMemory `en|fr`) + **file d'attente hors-ligne** traitée en 1 clic dès le retour du Wi-Fi.
- **Détection automatique des idiomes, phrasal verbs & tournures** : repère et souligne automatiquement les expressions journalistiques anglophones dans chaque article (y compris les articles en direct), avec traduction idiomatique EN → FR immédiate en 1 tap et extension rapide `←` / `→`.
- **Kiosque en direct & Bibliothèque IndexedDB** : actualisation automatique de 16 sources (*The Guardian*, *BBC News*, *NPR*, *France 24*, *Al Jazeera*, *The Conversation*, *Deutsche Welle*, *Ars Technica*, *CNBC*, *The Economist*), mode bilingue `EN+FR` et `FR`, plus import Coller / Fichier / URL.
- **Onglet Flashcards intégré (spécial E-Ink)** : révisez directement sur votre BOOX tout le vocabulaire, les idiomes et tournures sauvegardés (`EN → FR`, `Texte à trou`, `FR → EN`, suivi de maîtrise espacé sans animation 3D), + fiches PDF natives (`@media print`), Markdown `.md` et sauvegarde JSON.

---

## Guide pratique : Déployer sur GitHub Pages (gratuit)

Aucun build Node/Vite n'est requis : le projet est en HTML5 / CSS3 / ES Modules natifs avec chemins strictement relatifs (`./`).

1. Créez un dépôt public sur GitHub (ex. `foliopress`).
2. Copiez tout le contenu du dossier `foliopress/` à la racine du dépôt :
   ```bash
   git init
   git add .
   git commit -m "Initial FolioPress E-Ink PWA"
   git branch -M main
   git remote add origin https://github.com/<votre-utilisateur>/foliopress.git
   git push -u origin main
   ```
3. Sur GitHub, ouvrez **Settings → Pages** :
   - **Source** : *Deploy from a branch*
   - **Branch** : `main` / `/ (root)` → **Save**.
4. Après ~1 minute, l'application est en ligne en HTTPS sur :
   `https://<votre-utilisateur>.github.io/foliopress/`

*(Flux RSS & Import d'URL — déjà actif)* : le proxy CORS personnel [`cloudflare-worker/cors-proxy.js`](./cloudflare-worker/cors-proxy.js) est déployé sur `https://foliopress-cors-proxy.klebermeal.workers.dev/?url=` et pré-configuré dans **Paramètres → Proxy CORS personnel**.

---

## Installer la PWA sur tablette BOOX (Android)

### Option A — Google Chrome (recommandée pour PWA plein écran)
1. Ouvrez l'URL GitHub Pages dans **Chrome** sur votre BOOX.
2. Attendez 2 secondes que le Service Worker mette l'interface en cache.
3. Touchez le menu **`⋮` → « Ajouter à l'écran d'accueil » → « Installer »**.
4. L'icône **FolioPress** apparaît sur votre lanceur BOOX et s'ouvre en mode `standalone` (sans barre d'adresse).

### Option B — EinkBro (excellent sur e-ink)
1. Ouvrez l'URL dans **EinkBro**.
2. Ouvrez le menu EinkBro → **« Add to Home Screen »** (ou ajoutez-la en page de démarrage).
3. Activez le mappage des boutons de volume dans EinkBro (`PageUp` / `PageDown`) : FolioPress les intercepte nativement pour tourner les pages.

### Option C — NeoBrowser (navigateur natif BOOX)
1. Ouvrez l'URL dans **NeoBrowser**.
2. Menu **`≡` → « Ajouter un raccourci sur l'écran d'accueil »**.

---

## Réglage E-Ink optimal sur BOOX (Kaleido 3 — Note Air 3 C / 4 C / Tab Ultra C)

Appuyez longuement sur l'icône **FolioPress** sur la tablette → **Optimiser** (ou ouvrez le **Centre E-Ink** dans l'app) :

| Paramètre BOOX (E-Ink Center) | Valeur recommandée | Pourquoi |
| :--- | :--- | :--- |
| **Mode de rafraîchissement** | **Regal** (idéal) ou **Normal** | Zéro *ghosting* et rendu net des surlignages pastel Kaleido 3. Évitez *Speed* / *A2* / *X* : FolioPress ne fait aucun scroll ni aucune animation. |
| **Rafraîchissement complet (Full Refresh)** | Toutes les **5 à 8 touches** (ou 10 en mode Regal) | Garde le fond `#FFFFFF` immaculé sans flash inutile à chaque page. |
| **Couleur / Contraste (Kaleido 3)** | **Contraste sombre** : `0`–`5`, **Vivid Enhancement** : `Moyen` | Préserve les pastels `#FFF3A3` / `#CCE8FF` / `#D3F8D3` bien distincts sans saturer ni griser le fond blanc. |
| **DPI / Mise à l'échelle** | `300–350 DPI` (défaut système) | Garantit des boutons tactiles `≥ 48px` parfaitement proportionnés au doigt et au stylet. |
| **Mode N&B pur (optionnel)** | Activez **N&B pur** dans *FolioPress → Paramètres* | Si vous lisez en extérieur ou souhaitez une netteté maximale sans trame couleur, les surlignages basculent automatiquement en soulignements pleins, tiretés ou encadrés nets. |
| **Boutons de volume / Page-turner** | Mappés sur `PageUp` / `PageDown` ou `ArrowLeft` / `ArrowRight` | Reconnus directement par le lecteur paginé de FolioPress. |
