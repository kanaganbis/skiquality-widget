# skiquality-widget

Deux widgets Alpy pour SkiQuality :
- la **carte et la liste des magasins** de location de ski (pages stations) ;
- le **widget de réservation** (station, dates, skieurs, bouton « Voir les offres »), en 3 formats.

- `widget.js` / `widget.css` : le widget (Leaflet), chargé depuis jsDelivr.
- `shops.json` : magasins par station (clé = slug de la station dans le CMS Webflow).
  **Régénéré automatiquement** chaque lundi, ne pas l'éditer à la main.
- `stations-towns.json` : relie chaque station à une ou plusieurs « villes » Alpy (`town_id`). Créé au premier passage du script.
- `scripts/update_shops.py` : lit le flux Alpy (Worker Cloudflare), reconstruit `shops.json`.
- `.github/workflows/update-shops.yml` : lance le script chaque semaine, ou à la demande.

## Lancer une mise à jour à la main
GitHub → onglet **Actions** → « Mise à jour des magasins Alpy » → **Run workflow**.
Par défaut c'est une simulation (rien n'est modifié, le résumé s'affiche dans le run).
Décocher « Simulation » pour appliquer.

## Ajouter une station
1. Dans `shops.json`, ajouter l'entrée de la station (slug identique au CMS) avec `name`, `center`, `zoom` et `"shops": []`.
2. Dans `stations-towns.json`, ajouter `"slug-de-la-station": ["<town_id Alpy>"]`.
   Le `town_id` se lit dans le résumé du run : « Villes Alpy pas encore reliées à une station »
   et « Suggestions pour stations-towns.json » (villes ayant un magasin à moins de 15 km de la station).
3. Lancer la mise à jour.

Pays pris en compte : France, Suisse, Andorre, Italie et Autriche (`COUNTRIES` dans `scripts/update_shops.py` et `widget.js`).

## Garde-fous
- Le fichier n'est pas modifié si le nombre total de magasins chute de plus de 20 %.
- Si le flux ne renvoie plus aucun magasin pour une station, son ancienne liste est conservée.
- Les liens gardent `?referer=skiquality.com`.

## Widget de réservation (booking.js)

Un formulaire aux couleurs SkiQuality qui ouvre Alpy.com déjà rempli (station, dates,
âges des skieurs) dans un nouvel onglet, avec `?referer=skiquality.com` et
`rel="sponsored noopener"`. Aperçu : `demo.html`.

- `booking.js` / `booking.css` : le widget, chargé depuis jsDelivr.
- `stations-alpy.json` : les stations proposées dans la liste (clé = slug CMS,
  `alpy` = chemin après `https://www.alpy.com/fr/location-ski/`). Construit le
  2 déc. 2026 à partir des liens Alpy des pages stations publiées.

### Le code à coller dans Webflow (élément Embed)

Une seule fois par page (dans les réglages de la page ou le premier Embed) :

```html
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/kanaganbis/skiquality-widget@main/booking.css">
<script src="https://cdn.jsdelivr.net/gh/kanaganbis/skiquality-widget@main/booking.js" defer></script>
```

Puis, à l'endroit voulu, un des trois formats :

```html
<div class="sq-booking" data-format="bandeau"></div>   <!-- en longueur -->
<div class="sq-booking" data-format="carre"></div>     <!-- carré -->
<div class="sq-booking" data-format="vertical"></div>  <!-- colonne -->
```

Sur le modèle Station, ajouter la station (champs CMS insérés dans l'Embed) :
`data-station="{Slug}" data-name="{Nom}" data-alpy="{Lien affilié ALPY}"`.
La station est alors présélectionnée, même si elle n'est pas encore dans `stations-alpy.json`.

Le widget prend la largeur de son conteneur et s'adapte à cette largeur
(bandeau sur une ligne à partir de 900 px, un champ par ligne sur téléphone).

### Nouvelles stations : automatique
Sur skiquality.com, le widget lit le sitemap du site (la liste des pages publiées) :
- il ne montre que les stations dont la fiche est **publiée** (une fiche en brouillon
  ou programmée reste cachée jusqu'à sa publication) ;
- une fiche publiée absente de `stations-alpy.json` est lue une fois : nom et massif
  dans le titre de la page (« Nom : Station de ski Massif | SkiQuality »), lien dans
  le champ « Lien affilié ALPY ». Le navigateur du visiteur garde le résultat 12 h.
  Sans lien Alpy, la station n'apparaît pas.

Rien à faire donc à la publication d'une fiche. Ajouter la station dans
`stations-alpy.json` reste utile (un peu plus rapide), ainsi que mettre dans
`sansAlpy` les fiches publiées sans lien Alpy, pour qu'elles ne soient pas lues :
`"slug-cms": {"name": "Nom", "massif": "Alpes du Nord", "alpy": "france/rhone-alpes/xxx"}`,
puis vider le cache jsDelivr :
`https://purge.jsdelivr.net/gh/kanaganbis/skiquality-widget@main/stations-alpy.json`.

Hors de skiquality.com (page de démo), sans sitemap, toute la liste du fichier s'affiche.
