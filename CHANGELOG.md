# Journal des versions — Syllig Study

Numérotation : 0.01, 0.02… (une version par mise en ligne). La version en ligne est visible sur la page de connexion et sur /api/version.

## 0.01 — 22/11/2026
Première version numérotée (déjà en ligne avant numérotation : socle, générateur de consignes, écran fixe, leçon en pages, onglets, thèmes, mises à jour automatiques).
- Numéro de version affiché dans l'application.
- Réinitialisation d'un cours pour un élève (tentatives, évaluations, exercices, points, progression) et réinitialisation complète d'un élève, depuis l'espace parent.
- Lifting complet après audit (3 agents : parcours par rôle, design, code et sécurité) :
  - Élève : menu « Aujourd'hui · Mes cours · Mes résultats · Mon espace », mes cours en onglets (À faire / Acquis / À venir), choix du thème dans « Mon espace ».
  - Parent : menu « Accueil · À faire · Activité · Enfants » ; page « À faire » qui regroupe demandes d'évaluation et copies à valider ; fiche enfant en onglets (Cours, Règles et thème, Compte, Repartir de zéro).
  - Contenu : « À relire », catalogue filtrable, « Comptes » pour donner l'accès contenu à un parent.
  - Un même compte peut être parent et administrateur, avec bascule d'espace dans la barre du haut.
- Thèmes revus : « Girly ✦ Ice blue » (thème de Léa, couleurs du pré-projet), « Framboise », « Graphite & Volt », « Lagon », « Classique ».
- Sécurité : limitation des essais de connexion, une seule évaluation ouverte à la fois, correction non validable deux fois, journal d'activité protégé contre les suppressions en cascade.
- Mises à jour automatiques plus robustes : la construction ne dépend plus de Docker Hub, 3 essais en cas de coupure réseau, et une version en échec est retentée (jusqu'à 3 fois) au lieu d'être abandonnée.

## 0.02 — 23/11/2026
- Numéro de version visible en haut de chaque écran (à côté du logo), et plus lisible sur la page de connexion.
- Actions groupées : cases à cocher + « Tout sélectionner » sur les listes de gestion.
  - Parent : réinitialiser plusieurs cours d'un coup, changer l'ordre de plusieurs cours, autoriser ou reporter plusieurs demandes d'évaluation, exporter seulement les copies choisies.
  - Contenu : publier plusieurs brouillons d'un coup (« À relire » et catalogue).
- Nom « Syllig Study » et « Se déconnecter » de nouveau lisibles sur les thèmes à barre sombre.

## 0.03 — 23/11/2026
- Nouvel habillage « application » :
  - Barre latérale sombre aux couleurs du thème, avec icônes, compteurs, profil et déconnexion.
  - Sur téléphone, barre d'onglets en bas.
- Page de connexion en deux panneaux (présentation et formulaire).
- Cartes plus élégantes ; tableau de bord parent avec des tuiles de chiffres clés colorées, chacune avec son icône.

## 0.04 — 23/11/2026
- 4 nouveaux thèmes girly : Lavande, Pêche corail, Barbe à papa, Nuit étoilée (soit 6 thèmes girly au total).
- Choix du thème rangé par familles (Girly, Garçon, Neutres), avec un aperçu de la barre latérale de chaque thème.

## 0.05 — 23/11/2026
- Nouveau logo « livre-aurore » (un soleil qui se lève derrière un livre ouvert) :
  - « Syllig » en lettres à empattements, « STUDY » en capitales espacées.
  - Présent dans la barre latérale, la barre mobile et la page de connexion, ainsi que dans l'icône d'onglet du navigateur.
  - Couleurs adaptées à chaque thème.

## 0.06 — 24/11/2026
- Niveaux scolaires multiples et dossier scolaire :
  - Nouveau niveau **3e générale** (collège, cycle 4), avec le programme officiel : 191 cours dans 12 matières, les priorités tenant compte du brevet. La Seconde générale est conservée.
  - Kausar passe en 3e générale. Il s'agit d'une correction de niveau : son compte ne change pas.
  - **Dossier scolaire** de chaque élève, année après année :
    - côté parent, onglet « Dossier scolaire » de la fiche enfant ;
    - côté élève, page « Mon dossier scolaire ».
  - Changement de niveau, de deux façons :
    - passage dans une nouvelle année : l'année en cours est clôturée et son bilan archivé ;
    - correction du niveau de l'année en cours.
  - Matières suivies au choix pour chaque élève (par exemple une seule LV2).
  - Parcours qui fait alterner les matières, au lieu d'enchaîner tous les cours de français.
  - Catalogue de l'espace contenu filtrable par niveau. Le générateur de consignes prend un exemple du même niveau.
- Corrections issues des audits :
  - Espace élève :
    - Sur téléphone, le bas des pages n'est plus caché.
    - La leçon s'ouvre en haut de chaque page, et le lien « revoir la partie » mène à la bonne partie.
    - Le score des exercices est corrigé.
    - Points de progrès cumulés, avec des paliers.
    - Niveaux de maîtrise en couleurs progressives, et non plus en couleur d'alerte.
    - Textes neutres (élève fille ou garçon).
    - Pages « introuvable » et « erreur » en français.
  - Espace parent et contenu :
    - Comptes : messages de confirmation et retrait groupé avec confirmation.
    - Un seul style « danger » pour toutes les actions destructrices.
    - Libellés clarifiés : « Pas maintenant » au lieu de « Plus tard ».

## 0.07 — 24/11/2026
- **13 premiers cours de 3e générale**, publiés automatiquement. Chacun comprend :
  - une leçon en pages avec des points de contrôle ;
  - 10 exercices sur 3 niveaux ;
  - une évaluation sur 20, avec 2 sujets.
- Les cours par matière :
  - Français : classes de mots et fonctions ; phrase simple et phrase complexe ; propositions subordonnées relatives et conjonctives.
  - Mathématiques : relatifs et fractions ; puissances et notation scientifique ; nombres premiers.
  - Histoire : la Première Guerre mondiale ; violences de guerre et génocide des Arméniens.
  - EMC : la Constitution de la Ve République.
  - Physique-Chimie : atomes et molécules.
  - SVT : cellules, chromosomes et ADN.
  - Anglais : présent simple et présent en be + -ing.
  - Technologie : besoin et cahier des charges.
- Correction automatique : le signe moins typographique (claviers de téléphone) est accepté.

## 0.08 — 24/11/2026
- Correction automatique plus juste :
  - Dans les réponses courtes, le signe moins, la barre de fraction et la virgule comptent : « -1/3 », « 1/3 » et « 1,3 » ne se confondent plus.
  - Les 323 réponses attendues des cours ont été revérifiées.
- Relecture « professeur » des cours de mathématiques, sciences, technologie et anglais. Quatre cours ont été précisés : plus de formulations acceptées, une règle d'orthographe anglaise complétée, des tournures clarifiées.
- Bibliothèque de cours : un cours corrigé est republié automatiquement en nouvelle version, sauf s'il a été modifié dans l'espace contenu.
- Espace parent :
  - Correction d'une copie : les points sont contrôlés avant l'envoi (plus aucune saisie perdue), avec le total en direct et une confirmation avant de rendre la note visible.
  - Ordre du parcours : les cours sont regroupés par matière, et le choix est enregistré aussitôt.
  - « Cours acquis » est calculé sur les cours disponibles.
  - Onglets de la fiche enfant lisibles sur téléphone.
- Espace contenu :
  - Confirmation et message à la publication.
  - Possibilité d'écarter un brouillon, seul ou en groupe.
  - Niveau affiché sur chaque cours.
  - Message après l'import de plusieurs fichiers.
- Numéro de version en haut de la barre latérale.

## 0.09 — 24/11/2026
- 4 nouveaux cours de 3e :
  - Mathématiques : fractions irréductibles et problèmes de partage.
  - Physique-Chimie : les ions.
  - Espagnol LV2 : le présent de l'indicatif.
  - Allemand LV2 : le présent et la place du verbe.
- Relecture « professeur » des cours de français, d'histoire et d'EMC :
  - Citations historiques rétablies dans leur texte exact.
  - Révision constitutionnelle du 8 mars 2024 (IVG) ajoutée.
  - Précision sur l'article 11 (référendum).
  - Nuance sur le « premier génocide du XXe siècle ».
  - Beaucoup plus de formulations acceptées dans les réponses courtes.

## 0.10 — 24/11/2026
- 5 nouveaux cours de 3e :
  - Français : les subordonnées circonstancielles.
  - Anglais : le prétérit simple et le prétérit en be + -ing.
  - Histoire : la révolution russe et l'URSS de Staline.
  - SVT : gènes, allèles et caractères.
  - Technologie : fonctions, solutions techniques et évolution des objets.
- Soit **22 cours de 3e générale** disponibles, couvrant toutes les matières principales et les deux LV2.

## 0.11 — 24/11/2026
- Correction d'affichage : le gras et l'italique s'affichent correctement, au lieu des astérisques bruts. C'était le cas dans :
  - les points de contrôle de la leçon ;
  - les choix de réponse des exercices et des évaluations ;
  - les objectifs ;
  - les bilans, les copies et l'aperçu du cours.
- Nouveau test : chaque cours de la bibliothèque est parcouru de bout en bout (leçon, exercices, évaluation, correction du parent). Les 22 cours de 3e obtiennent 20/20 avec les réponses du corrigé.

## 0.12 — 24/11/2026
- Relecture « professeur » des 9 cours de la deuxième vague :
  - Erreurs scientifiques corrigées (caractère acquis, cellule à plusieurs noyaux).
  - Tolérance trop large corrigée en technologie.
  - Une réponse espagnole qui était acceptée sans son accent, alors que l'accent change la forme, passe en QCM.
  - Un point de contrôle d'anglais qui avait deux bonnes réponses est corrigé.
  - Précisions historiques sur la Grande Terreur et sur la capitale de l'URSS.
  - « donc » est classé en adverbe, selon la terminologie 2020.
- Correction automatique : une unité ou « % » écrite après un nombre est acceptée (« 25 % », « 50 km »).
- Parent : les questions corrigées automatiquement sont ajustables, pour accorder des points partiels prévus au barème.
- Élève :
  - Mode concentration pendant l'évaluation : la navigation est masquée et une sauvegarde est faite en quittant la page.
  - Page du cours avec un bouton principal « Commencer / Continuer » et un retour à « Mes cours ».
  - Boutons avec un état « Un instant… ».
  - Titres de page accessibles.
  - Minuteur annoncé seulement à 5 min, 1 min et 10 s.
- Parent : l'enfant choisi est retenu d'une page à l'autre.
- Démarrage du site : un fichier de cours illisible est ignoré au lieu de bloquer le démarrage.

## 0.13 — 24/11/2026
- 8 nouveaux cours de 3e, soit **30 cours** de 3e générale :
  - Français : les temps de l'indicatif et leurs valeurs.
  - Mathématiques : racines carrées.
  - Histoire : l'Allemagne nazie et les démocraties fragilisées.
  - EMC : séparation des pouvoirs et laïcité.
  - Physique-Chimie : tests d'identification des ions.
  - SVT : la division cellulaire (mitose).
  - Anglais : present perfect (since, for, already, yet).
  - Technologie : impact environnemental et cycle de vie d'un objet.
- Chaque nouveau cours a été parcouru de bout en bout par le test automatique (20/20 avec le corrigé).

## 0.14 — 24/11/2026
- Espace contenu : nouvelle page **Programmes**. Pour chaque niveau, elle affiche les matières, les cours publiés sur le programme et le nombre d'élèves inscrits.
- Journal d'activité du parent : filtres (évaluations, leçons et exercices, actions du parent) et navigation vers les événements plus anciens.
- Exercices : les onglets indiquent les réponses rédigées qui restent à vérifier, et « Pas encore » a un style bien distinct.
- Niveaux : la 3e générale est bien rangée au collège, avant la Seconde.

## 0.15 — 24/11/2026
- Relecture « professeur » des 8 cours de la troisième vague :
  - Français : les réponses où seul l'accent fait la différence passent en QCM.
  - Histoire : une erreur corrigée sur le IIIe Reich, le texte des accords de Matignon précisé.
  - EMC : le Concordat de 1801 est mieux expliqué.
  - Mathématiques : ce qui dépasse le programme de 3e (produit et quotient de racines) passe en « Pour aller plus loin ».
  - Physique-Chimie : consignes de sécurité sur le chlorure de baryum.
  - Anglais : plus de formulations acceptées.
  - Ordre croissant rétabli dans les QCM numériques.
- Correction automatique : comparaison des décimaux fiabilisée (7,07 et 7,071 sont bien distingués).
- Les **30 cours de 3e** passent tous le test de bout en bout (20/20 avec le corrigé).

## 0.16 — 24/11/2026
- Espace élève : les textes qui expliquaient ce que les parents voient ou ne voient pas sont supprimés. Cela concerne :
  - la page « Mon espace » ;
  - les consignes de l'évaluation ;
  - le message affiché en quittant la fenêtre ;
  - le bilan.

## 0.17 — 24/11/2026
- **Zone grise sous le contenu supprimée.**
  - Cause : un libellé invisible des QCM, prévu pour les lecteurs d'écran, sortait de la zone qui défile et agrandissait la page entière.
  - La page ne peut plus défiler ni « rebondir » sur téléphone et tablette.
  - L'application garde toute la hauteur de l'écran après la fermeture du clavier (Firefox Android).
  - 44 pages vérifiées sur téléphone et sur ordinateur : aucune ne dépasse de l'écran.
- **Barre d'avancement des questionnaires** (exercices et évaluation) :
  - Toute la largeur, en haut, avec « X / 10 questions répondues ».
  - Bouton « Prochaine question sans réponse », qui y amène directement.
  - Sur téléphone, la barre reste visible en haut de l'écran pendant le défilement.
  - Les questions déjà répondues ont un contour coloré.
- Exercices : la consigne passe dans la liste des questions, ce qui laisse plus de place aux questions sur les petits écrans.
- Le défilement compte désormais comme une activité : la fenêtre de pause n'apparaît plus pendant la lecture.

## 0.18 — 24/11/2026
- **Départ à zéro pour Kausar**, à la demande du parent. Sont effacés :
  - l'avancement des cours, les leçons, les exercices, les évaluations et les notes ;
  - les points, les séances et le journal d'activité.
- Le dossier scolaire de l'année 2026-2027 en 3e générale repart d'aujourd'hui, et le nouveau journal commence par « Parcours réinitialisé ».
- Le compte, le mot de passe, le niveau (3e générale), les réglages et le thème sont conservés.

## 0.19 — 24/11/2026
Recette complète de l'espace élève (un agent testeur a joué l'élève sur téléphone et sur ordinateur). Corrections :
- **Aucune réponse perdue** (exercices et évaluation) :
  - enregistrement moins d'une seconde après la frappe, et au départ de la page (Quitter, onglet, rechargement) ;
  - le serveur fusionne les réponses au lieu de les remplacer : une page rechargée ne peut plus effacer une réponse ;
  - la page relit les dernières réponses enregistrées à l'ouverture.
- « Refaire les exercices » repart d'un questionnaire vide.
- Leçon : le bouton « Suivant » se débloque dès que le point de contrôle est réussi.
- Dossier scolaire lisible sur téléphone, sans débordement.
- Ordinateurs à écran peu haut : en-têtes compacts, la zone de questions gagne 50 %.
- Détails :
  - une leçon commencée affiche « Leçon en cours » et « Continuer » ;
  - pendant une demande d'évaluation, l'accueil indique « en attente de l'accord » ;
  - « +50 points » n'est annoncé qu'au moment où ils sont gagnés ;
  - une réponse vide ne peut plus être cochée « Réussi » ;
  - recharger la page n'est plus compté comme une sortie de fenêtre ;
  - les tableaux des leçons sont lisibles sur téléphone ;
  - page « introuvable » en français ;
  - le total de la copie s'affiche dès l'ouverture côté parent ;
  - l'onglet du bas s'appelle « Thème ».
- Nouveaux tests :
  - `e2e-eleve-scenarios.mjs` : accord du parent, fin du temps, export et import, révision, 2e tentative ;
  - `e2e-sauvegarde.mjs` : aucune réponse perdue.

## 0.20 — 24/11/2026
- **Fin de l'erreur « Application error: a client-side exception »** après une mise en ligne.
  - Cause : une page restée ouverte pendant une mise à jour appelait des fonctions de l'ancienne version, inconnues du nouveau serveur.
  - Désormais, la page le détecte et se recharge d'elle-même, une seule fois, sur la nouvelle version. Les réponses sont déjà enregistrées.
  - Reproduit puis vérifié : une leçon ouverte sur l'ancienne version, une mise en ligne, puis un clic sur le point de contrôle. La page se recharge proprement au lieu de planter.
- Page d'erreur générale en français (« Un instant… »), avec un bouton pour recharger la page.
- Espace contenu : page d'erreur dédiée.

## 0.21 — 24/11/2026
- Évaluation : « Remettre ma copie » remet la copie tout de suite. La confirmation s'affiche dans la page (« Oui, remettre » / « Continuer ») au lieu d'une fenêtre du navigateur : Firefox pouvait bloquer cette fenêtre sans rien dire, et la copie restait coincée jusqu'à la fin du chrono. Si la remise échoue (connexion coupée), un message invite à réessayer, sans rien perdre.
- Même confirmation dans la page pour « Voir les corrigés » (exercices incomplets), « Refaire les exercices » et la publication ou l'écartement d'un cours.
- Mot de passe oublié :
  - lien « Mot de passe oublié ? » sur la page de connexion ;
  - compte élève : la demande arrive chez le parent, dans « À faire » (avec la pastille), où il choisit le nouveau mot de passe ; actions groupées pour marquer des demandes comme réglées ;
  - compte parent : la demande arrive dans Contenu › Comptes ; l'administrateur crée un lien à usage unique (48 h) à envoyer par SMS ou messagerie, et le parent choisit lui-même son nouveau mot de passe ;
  - même réponse que l'identifiant existe ou non, demandes limitées ; un changement de mot de passe ferme les sessions ouvertes ailleurs.
- « Mon mot de passe » (icône clé dans la barre) : chaque compte peut changer son mot de passe.
- Petits téléphones : la barre du haut ne déborde plus pour un compte à deux espaces (Famille + Contenu).

## 0.22 — 24/11/2026
- Contenu › Comptes : nouvelle vue « Familles et comptes ». L'administrateur voit toutes les familles, chaque parent et chaque élève avec son identifiant de connexion, son niveau, sa dernière connexion et le nombre d'appareils connectés.
- Sur chaque compte (adulte ou élève) : « Lien nouveau mot de passe » (lien à usage unique, 48 h).
- Actions groupées : « Déconnecter de tous les appareils » et « Donner l'accès Contenu » (les comptes élèves sont ignorés).

## 0.23 — 24/11/2026
- IA de correction branchée (Contenu › IA de correction) : au choix Claude (Anthropic) ou Gemini (Google). La clé est vérifiée auprès du fournisseur, puis enregistrée chiffrée. Pour Gemini, la liste des modèles vient de la clé.
- Famille › À faire : bouton « Corriger avec l'IA » (toutes les copies en attente) et action groupée « Corriger la sélection avec l'IA ». L'IA propose les points et les commentaires des réponses rédigées ; seules les réponses partent chez le fournisseur, sans le nom de l'élève.
- Action groupée « Valider les notes proposées » : valide d'un coup les copies pré-corrigées (on peut toujours vérifier et ajuster chaque copie avant).
- L'export / import manuel pour Claude reste disponible.

## 0.24 — 24/11/2026
- IA de correction : après « Vérifier et enregistrer », le fournisseur choisi (Gemini) reste coché. Avant, le formulaire se remettait sur « Claude » alors que Gemini était bien enregistré.
- Gemini : Google laisse dans sa liste des modèles retirés, qui répondent « 404 » (ex. gemini-2.5-flash). La plateforme essaie désormais vraiment le modèle avant de l'enregistrer et choisit le « Flash » le plus récent qui répond. Si Google retire un modèle plus tard, la correction passe seule sur un autre et le signale.
- Les messages d'erreur de Google sont affichés en clair.

## 0.25 — 24/11/2026
- Plus aucune fenêtre du navigateur (« study.syllig.com indique… ») : toutes les confirmations s'affichent dans une fenêtre aux couleurs de l'application, avec un titre clair, une précision et un bouton qui dit ce qu'il fait (ex. « Valider 9,75/20 »). Échap ou « Annuler » ferment sans rien faire. Sur téléphone, la fenêtre s'ouvre en bas de l'écran, avec de grands boutons.
- Concerné : validation et modification d'une note, changement de niveau ou d'année, toutes les actions groupées, publication et écartement des cours, « Refaire les exercices ».
- Bulles des formulaires : à la place de « Veuillez renseigner ce champ » du navigateur, un message en français sous le champ (« Ce champ est à remplir », « Au moins 8 caractères »…), qui disparaît dès que l'on tape.
- Infobulles (icônes clé et déconnexion, version, « Pas maintenant »…) aux couleurs de l'application.

## 0.26 — 24/11/2026
- Famille › Bilan (nouveau) :
  - « Ce que montrent les chiffres » : pour chaque cours, temps réel de leçon comparé à la durée prévue, points de contrôle réussis du premier coup, exercices, évaluation (note, temps utilisé, questions vides). Signaux clairs : leçon survolée, évaluation bâclée, copie vide, écart exercices / évaluation, distraction.
  - « Bilan par l'IA » : synthèse, origine probable des difficultés (lacunes des années précédentes, notions de cette année, manque d'implication, ou pas encore possible de trancher) avec les preuves chiffrées, implication, matière par matière, bases à consolider, conseils pour les parents, limites et niveau de confiance. Aucun prénom n'est envoyé à l'IA. Historique des bilans, avec suppression groupée.
  - « Test de positionnement » : préparé par le bilan sur les bases des années précédentes, proposé à l'élève en un clic, corrigé automatiquement. Résultats par notion et par niveau, avec une alerte si le test a été fait trop vite. Le bilan suivant en tient compte.
- Élève : le test apparaît dans « Aujourd'hui ». Réponses enregistrées au fil de l'eau, chrono, mode concentration, puis correction expliquée.
- Contenu › Leçons à créer (nouveau) : les leçons de rattrapage proposées par les bilans, regroupées (« proposée 2 fois »), sans nom d'élève. Actions groupées : marquer comme créées, écarter, remettre à créer.
- Téléphone : la barre d'onglets de l'espace Contenu tient sur une ligne.

## 0.27 — 24/11/2026
- Mistral (France, données traitées dans l'Union européenne) ajouté comme fournisseur d'IA, à côté de Claude et Gemini.
- Contenu › IA : une clé par fournisseur, chacune vérifiée puis chiffrée, et une IA par tâche (correction, bilan). Mistral Small est conseillé pour les corrections, Mistral Large pour les bilans.
- RGPD :
  - Règle Europe : les données d'élèves ne partent que chez un fournisseur européen, sauf dérogation explicite de l'administrateur. L'ancien réglage Gemini est bloqué jusqu'à cette dérogation, et une clé Mistral le remplace d'office.
  - Consentement du parent par enfant, séparé pour la correction et pour le bilan, désactivé par défaut (Famille › Bilan › Confidentialité et IA). Sans accord, rien n'est envoyé.
  - Nettoyage avant envoi : prénoms, identifiants, e-mails, téléphones et adresses sont retirés des réponses, y compris dans l'export manuel pour Claude.
  - Journal des envois : le parent voit exactement ce qui est parti, chez qui (UE ou hors UE) et quand. Il peut effacer des lignes en groupe.
  - Conservation : les bilans, les tests terminés et le journal sont effacés automatiquement après 6 mois, 1 an ou 2 ans (réglable).
  - Page publique « Confidentialité » (lien sur la page de connexion) : données, finalités, fournisseurs en service, durées, droits, CNIL.

## 0.28 — 24/11/2026
- Automatismes, réglés par le parent pour chaque enfant (Famille › Bilan › Confidentialité et IA), uniquement avec son accord :
  - correction par l'IA dès la remise d'une copie (le parent valide toujours la note) ;
  - bilan automatique, toutes les 3 évaluations notées ou chaque semaine s'il y a eu du travail ;
  - test de positionnement proposé automatiquement à l'élève après un bilan.
- Rédaction des cours par l'IA (nouvelle tâche « Rédaction des cours », aucune donnée d'élève envoyée) :
  - Catalogue : bouton « Rédiger avec l'IA » sur chaque cours et action groupée. Le cours est rédigé en arrière-plan, contrôlé par le validateur (second essai automatique s'il est refusé), puis placé en brouillon dans « À relire ». Rien n'est publié sans validation.
  - Leçons à créer : « Rédiger avec l'IA » range chaque leçon dans un chapitre « Remise à niveau » au niveau de l'élève, puis la fait rédiger. À la publication, la leçon passe en tête du parcours des élèves concernés.
  - Option administrateur : rédiger automatiquement les leçons de rattrapage proposées par les bilans.
- Contenu › IA : section « Travail en arrière-plan » (tâches en attente, en cours, terminées, en échec ; relancer ou retirer en groupe ; « Vérifier les automatismes maintenant »).
- À faire : « Correction IA en cours… » sur les copies en traitement ; actions groupées disponibles dès la première copie.

## 0.29 — 24/11/2026
- Rédaction des cours par l'IA, beaucoup plus fiable :
  - Réponse reçue au fil de l'eau (Mistral et Gemini, comme déjà pour Claude). Avant, une rédaction de plus de 5 minutes était coupée en silence puis recommencée, jusqu'à 3 fois.
  - Deux files séparées : les corrections et bilans ne restent plus bloqués derrière la rédaction d'un cours.
  - Au redémarrage du serveur, une tâche interrompue repart aussitôt (avant : 20 minutes d'attente).
  - Avancement visible : « essai 1/2 · environ 40 % rédigé », temps écoulé, erreur précédente.
- Les pages (Catalogue, Leçons à créer, À faire, IA) se mettent à jour toutes seules pendant qu'une tâche IA tourne : plus besoin de F5.

## 0.30 — 24/11/2026
- Cours par export / import avec Claude (claude.ai, sans clé d'API), vérifié de bout en bout en 9 clics. Une seule consigne couvre la leçon, les exercices corrigés et l'évaluation (2 sujets, 20 points, barèmes).
- Leçons à créer : « Ajouter au catalogue » range la leçon dans le chapitre « Remise à niveau » sans IA. Chaque leçon a ensuite son bouton « Préparer la consigne », puis « Brouillon importé : à relire ». À la publication, la leçon passe en tête du parcours des élèves concernés et la suggestion est marquée créée.
- Réglages de la consigne proposés automatiquement, avec l'explication :
  - durée de la leçon et temps imparti de l'évaluation selon le niveau ;
  - temps de rédaction en plus pour le français et l'histoire ;
  - format court et très guidé pour les remises à niveau ;
  - plus d'exercices pour les notions prioritaires.
  Ils restent modifiables, avec « Revenir aux réglages proposés ». La rédaction par l'IA utilise les mêmes réglages.
- Page de relecture d'un cours : carte « Paramètres du cours », avec les valeurs du fichier, qui sont celles appliquées aux élèves. Une alerte n'apparaît que si c'est pertinent pour l'élève : temps imparti différent de celui demandé (c'est son chrono), un seul sujet, barème différent de 20, moins de 5 exercices, leçon deux fois trop longue ou trop courte.

## 0.31 — 24/11/2026
- Contenu › IA : « + Ajouter un fournisseur d'IA » pour toute API compatible OpenAI (GLM / Z.ai, OpenAI, DeepSeek, OVHcloud, Scaleway, Infomaniak…).
  - On indique : nom, adresse de l'API (complète, même sans « /v1 »), clé, lieu de traitement des données.
  - Les modèles peuvent être saisis à la main si le fournisseur ne publie pas sa liste ; chacun est vérifié par un vrai essai.
  - Le fournisseur se retire en un clic.
- Règle RGPD inchangée : un fournisseur hors UE est utilisable librement pour la rédaction des cours (aucune donnée d'élève), et pour la correction ou le bilan seulement avec la dérogation. Un fournisseur ajouté n'est jamais choisi d'office pour des données d'élèves.
- Le lieu de traitement est affiché partout : page IA, Famille › Bilan, journal des envois, page Confidentialité.
- Sécurité : les formulaires de clés restent inactifs tant que la page n'est pas prête. Avant, un clic trop rapide pouvait mettre la clé dans l'adresse de la page.

## 0.32 — 24/11/2026
- Contenu › IA, page repensée :
  - Seuls les fournisseurs enregistrés s'affichent. « + Ajouter un fournisseur » ajoute une ligne : on choisit le fournisseur dans la liste, on colle la clé, on coche ses fonctions. Liste : Mistral, Claude, Gemini, GLM (Z.ai), OpenAI, DeepSeek, Scaleway, OVHcloud, ou « Autre » (API compatible OpenAI). L'adresse et le lieu de traitement sont préremplis.
  - Sur chaque fournisseur, « Utilisé pour » : une case par fonction, avec le modèle choisi (le plus adapté est proposé). Une fonction n'a qu'un fournisseur, et la page indique celui qu'elle remplace.
  - Règle RGPD visible : chez un fournisseur hors UE, les fonctions avec données d'élèves sont grisées tant que la dérogation n'est pas accordée. Retirer la dérogation retire ces fonctions des fournisseurs hors UE.
  - « Réglages généraux » : dérogation, rédaction automatique des leçons de rattrapage, conservation, IA active.
  - « Remplacer la clé » sur chaque fournisseur, et « Retirer ».
- Les fonctions attribuables forment une liste centrale extensible : une nouvelle fonction apparaîtra d'elle-même sur la page, dans la règle Europe et sur la page Confidentialité.

## 0.33 — 24/11/2026
- Page Contenu › IA réorganisée par fonction, la plus simple à comprendre :
  1. **Qui fait quoi** : une ligne par fonction (correction, bilan, rédaction des cours…), avec l'IA qui s'en charge et son modèle. Une IA hors UE apparaît verrouillée (🔒) pour les fonctions avec données d'élèves, et une attribution devenue interdite est signalée « ⚠ bloqué ».
  2. **Mes clés** : une ligne par fournisseur (clé ✓, lieu de traitement, fonctions assurées), avec « Changer la clé », « Retirer » et « + Ajouter une clé » (fournisseur dans la liste, puis clé). L'adresse d'API et le modèle sont rangés dans « Options avancées », sauf pour « Autre », où ils sont indispensables.
  3. Réglages généraux. 4. Travail en arrière-plan.
- La liste des fonctions reste centrale et extensible : une nouvelle fonction ajoute d'elle-même une ligne à « Qui fait quoi ».

## 0.34 — 24/11/2026
- Qui fait quoi : la liste « Fournisseur » de chaque fonction propose tous les fournisseurs, pas seulement ceux qui ont déjà une clé. Pour un fournisseur sans clé, le champ « Collez la clé » et le bouton « Vérifier » apparaissent directement dans la ligne ; le modèle se règle ensuite tout seul.

## 0.35 — 24/11/2026
- Relecture d'un cours existant par l'IA :
  - Sur la page d'un cours, « Relire avec l'IA » : l'IA relit comme un inspecteur (erreurs de fond, corrigés faux, barèmes, adéquation au niveau). Elle rend un verdict (publiable, à corriger, à réécrire) et les problèmes classés par gravité, chacun avec l'endroit, le constat et la correction à faire.
  - « Faire corriger par l'IA » : une version corrigée arrive en brouillon dans « À relire » ; la version publiée reste en place.
  - Catalogue : « Relire avec l'IA » dans le menu de chaque cours et en action groupée.
  - Nouvelle fonction « Relecture et correction des cours » dans Qui fait quoi ; sans choix, elle utilise la même IA que la rédaction.
- Catalogue redessiné en tableau : colonnes Code, Cours, Statut, Actions alignées.
  - Statut : publié, à relire ou sans contenu, puis l'état de l'IA ou le résultat de la relecture.
  - Un seul bouton principal par ligne, les autres actions dans le menu « ⋯ ».
  - « Prioritaire » est discret, dans la ligne de description.

## 0.36 — 24/11/2026
- Rédaction de cours avec GLM et les autres fournisseurs compatibles OpenAI, plus robuste :
  - si le fournisseur refuse le « mode JSON » ou une réponse aussi longue, la plateforme réessaie sans, au lieu d'échouer ;
  - la réflexion des modèles qui « réfléchissent » avant d'écrire (ex. GLM) est prise en compte : « l'IA réfléchit avant d'écrire… » au lieu d'un blocage apparent ;
  - les erreurs signalées par le fournisseur en cours de route remontent en clair ;
  - si la réponse ne contient pas de JSON, le message d'échec montre son début.
- Mes clés :
  - bouton « Tester » sur chaque clé : temps de réponse, réponse structurée, réception au fil de l'eau, ou l'erreur exacte avec une piste (crédit épuisé, clé « Coding Plan » qui demande une autre adresse, modèle introuvable…) ;
  - pour un fournisseur ajouté, « Changer la clé ou l'adresse » permet aussi de corriger l'adresse de l'API.

## 0.37 — 25/11/2026
- Parent : nouvel écran « En direct » (menu) pour suivre l'activité de l'élève :
  - état à l'instant, rafraîchi toutes les 10 secondes sans recharger : « En train de travailler », « En pause » ou « Hors ligne », depuis quand, sur quel cours, minutes effectives de la séance ;
  - frise de la journée heure par heure : blocs de travail effectif et de pause, détail au survol, repère « maintenant » ;
  - 7 derniers jours : travail effectif et pauses par jour, ligne d'objectif quotidien, tableau des chiffres ;
  - indicateurs de la semaine : travail effectif, concentration (part du temps réellement actif), régularité, séance moyenne, sorties de fenêtre pendant les évaluations ;
  - répartition du travail sur 30 jours par activité (leçons, exercices, évaluations) et par matière.
- Accueil parent : pastille d'état en direct qui mène à cet écran.
- Les signaux d'activité (toutes les 15 s) sont conservés 90 jours puis effacés.

## 0.38 — 25/11/2026
- Bilan parent : nouvelle carte « Ne veut pas, ou n'arrive pas ? » :
  - deux mesures séparées sur 4 semaines : l'investissement (régularité, temps de travail, concentration, lecture des leçons, effort pendant les évaluations) et la compréhension (points de contrôle, exercices, évaluations, test de positionnement) ;
  - la compréhension n'est calculée que sur le travail fait sérieusement : une évaluation rendue trop vite ou à moitié vide compte dans l'investissement, pas dans la compréhension, et c'est signalé ;
  - carte à quatre zones (sur de bons rails, n'arrive pas, ne veut pas, à relancer), un point par matière, le profil actuel et ce qui aide le plus pour ce profil ;
  - niveau de fiabilité affiché ; pas de profil tant qu'il y a trop peu de travail ;
  - alerte « activité en baisse », et « possible découragement » quand la baisse suit une note faible.
- Le bilan rédigé par l'IA reçoit ces deux mesures pour distinguer l'élève qui ne veut pas de celui qui n'arrive pas.
- Écran « En direct » : résumé investissement / compréhension qui mène au bilan.
- Téléphones et tablettes : en-tête des leçons, exercices et évaluations plus compact ; barre « question sans réponse » sur une ligne ; onglets de parties sur une ligne qui glisse au doigt ; en paysage, le minimum au-dessus des questions.

## 0.39 — 25/11/2026
- Collège complet : programmes de 6e (148 cours), 5e (169 cours) et 4e (178 cours), d'après les textes officiels en vigueur en 2026-2027 (nouveaux programmes de français et de mathématiques en 6e et en 5e ; programme du cycle 4 de 2020 en 4e), avec les cours prioritaires du début d'année.
- Parent, « Enfants » : ajout d'un enfant plus complet :
  - fille ou garçon (thème proposé en conséquence), mois et année de naissance ;
  - classe proposée automatiquement selon l'âge, toujours modifiable ; un écart (redoublement, avance) est signalé sans bloquer ;
  - tiers-temps aux évaluations pour un enfant avec aménagement (PAP, PPS) : durée majorée d'un tiers, chrono du serveur compris.
- Fiche de l'enfant, « Règles et thème » : profil scolaire modifiable (naissance, fille ou garçon, tiers-temps).
- Liste des enfants : âge et aménagement visibles.
- Contenu, catalogue : s'ouvre sur le niveau où il y a le plus de cours publiés ; la recherche porte sur tous les niveaux (le niveau est indiqué sur chaque ligne).

## 0.40 — 25/11/2026
- Test de rentrée pour chaque classe (6e, 5e, 4e, 3e, Seconde) : 24 questions sur les bases des années précédentes (maths, français, anglais), écrites à l'avance et corrigées automatiquement, sans IA ni donnée envoyée.
  - Proposé d'emblée quand le parent ajoute un enfant (case cochée par défaut), ou à tout moment depuis le Bilan.
- Questionnaire « Comment tu travailles ? » pour l'élève (2 minutes, 14 phrases + 2 questions libres facultatives), au début puis toutes les 6 semaines, jamais en même temps qu'un test :
  - le parent voit dans le Bilan son ressenti : envie d'apprendre, sens, pression, confiance, stress, organisation, aide disponible, conditions de travail ; les points d'attention sont signalés avec ce qui aide ; l'évolution depuis la fois précédente ;
  - « Lui reproposer maintenant » ;
  - le bilan IA reçoit les scores (jamais les phrases libres).
- Motivation (approche « soutien plutôt que contrôle ») :
  - l'élève peut choisir lui-même son prochain cours (« Ou choisis toi-même ») ;
  - après une évaluation, l'effort est souligné autant que la note (temps pris, tout tenté), avec un conseil quand la copie est rendue trop vite ou laissée vide ;
  - « Mes progrès » dans ses résultats : lui par rapport à lui-même (temps de travail, niveaux gagnés, plus belle remontée), jamais de comparaison avec d'autres.
- 6 premiers cours de 4e publiés (leçon, exercices, évaluation) : classes de mots et fonctions, accord du participe passé, multiplier et diviser des relatifs, additionner et soustraire des fractions, réduire une expression littérale, Pythagore (calculer une longueur).
- Correction automatique plus juste pour les réponses courtes : les signes + et − d'une expression et les exposants comptent désormais (« 5x+9 » n'est plus accepté pour « 5x−9 », ni « 3x » pour « 3x² ») ; « 3 x » = « 3x », et les mots composés (« peut-être ») restent tolérants.

## 0.41 — 25/11/2026
- Exercices : l'élève n'est plus jamais bloqué avant l'évaluation. « Enregistrer mon résultat » est toujours disponible ; les réponses rédigées non comparées au corrigé comptent « Pas encore », avec un avertissement clair et un bouton « Prochaine à comparer » qui y mène directement (même dans un autre onglet).
- Parent, « Activité » : journal regroupé jour par jour, un bloc par cours : où l'élève en est arrivé (leçon, contrôles, exercices, note), son temps effectif, ce qui mérite d'en parler ; le détail minute par minute se déplie ; pages de 7 jours.
- Parent, « Bilan » : « Où va-t-il ? », la trajectoire sur 12 semaines :
  - investissement semaine par semaine et compréhension (3 semaines glissantes, travail sérieux seulement), avec tendance (en hausse, stable, en baisse) et une lecture en clair ;
  - « Dans quoi il progresse » : une courbe par matière ;
  - son ressenti d'un questionnaire à l'autre (envie, confiance, stress, organisation) ;
  - la semaine en cours est comptée au prorata des jours écoulés et tracée en pointillés.
- Site d'essai (préparé) : une copie séparée de l'application sur le même serveur (« essai.study.syllig.com »), avec sa propre base recopiée chaque nuit depuis les vraies données, IA désactivée et bandeau « Site d'essai ». Les nouveautés y passent d'abord, sans jamais toucher au travail des élèves. Il s'active dès que l'adresse existe dans le DNS.

## 0.42 — 25/11/2026
Principe du propriétaire : on ne montre que ce qui est mesuré de façon sûre, jamais d'estimation ni d'interprétation. Corrections issues de l'audit de conformité.
- Valeurs fausses corrigées :
  - jours travaillés comptés par jour (temps cumulé de la journée), et non plus par séance ;
  - « En direct » : les indicateurs portent sur les 7 derniers jours civils (plus de « 8/7 ») ;
  - tiers-temps : la durée réellement accordée (échéance du serveur) sert partout, y compris dans le bilan de l'élève (« remise en 40 min sur 40 ») ;
  - « Mes progrès » : la plus belle remontée ne mélange plus deux cours de même titre ; les niveaux gagnés comptent tous les niveaux franchis ;
  - semaines calculées à l'heure de Paris, sans heure perdue ni comptée deux fois aux changements d'heure ;
  - correction automatique : une réponse sans chiffre n'est jamais acceptée pour un nombre ; « 3² » n'est plus confondu avec « 32 » ; une question générée sans réponse est écartée.
- Bilan, « Travail et résultats » (remplace « Ne veut pas, ou n'arrive pas ? ») : uniquement des faits sur 28 jours, chacun avec sa définition — jours travaillés, temps effectif, part du temps où il agit sur la page, leçons terminées, copies complètes ou non, moyenne des copies complètes et des incomplètes séparément, contrôles réussis du premier coup, exercices corrigés par la plateforme (l'auto-évaluation de l'élève comptée à part), le tout par matière. Plus de score composite, de profil ni de « fiabilité ».
- Bilan, « Évolution sur 12 semaines » : temps et jours travaillés par semaine, réussite aux contrôles et aux exercices par semaine (avec le nombre de questions), comparaison chiffrée des 4 dernières semaines terminées avec les 4 précédentes, chaque résultat par matière dans l'ordre. Plus de tendance extrapolée ni de cause supposée.
- Questionnaire : le parent lit les réponses exactes de l'élève (et ce qui a changé depuis la fois précédente), sans pourcentage ni interprétation.
- « Concentration » renommée « Temps où il agit sur la page », avec sa définition.
- Révisions : chaque révision mène aux exercices du cours ; refaire les exercices la marque comme faite (« Révision faite » dans le journal).
- Bilan de l'élève : « Ce que tu as réussi dans cette évaluation » (au lieu de « Ce que tu sais faire maintenant »).
- Le bilan IA reçoit ces faits et les réponses exactes du questionnaire, avec la consigne de ne jamais conclure à un trait psychologique.

## 0.43 — 25/11/2026
Contre-audit de conformité de la 0.42 : corrections, et application de la règle « ne montrer que ce qui est sûr ».
- « Évaluations faites en entier » compte toutes les copies remises, notées ou non (une copie vide en attente de note était oubliée).
- Temps de leçon limité aux 28 jours affichés.
- Évolution sur 12 semaines : les semaines antérieures à la première activité affichent « — » (plus de comparaison avec des zéros) ; chaque pourcentage indique son effectif (« 68 sur 80 ») ; aucun pourcentage sous 5 questions ; par matière, les séries d'exercices et les notes des copies sont listées telles quelles, sans moyenne ni comparaison ; le questionnaire montre tout changement de réponse.
- Bilan par l'IA : plus d'« origine probable », de « niveau d'implication » ni de « confiance » déclarée par le modèle ; une notion n'est « à revoir » que si une erreur précise la montre.
- Test de positionnement : score par matière et liste des questions ratées comme « pistes à vérifier » (une question par notion ne prouve pas qu'elle n'est pas sue).
- Exercices : la note retenue (maîtrise, parent, journal) ne compte que les questions corrigées par la plateforme ; l'auto-évaluation de l'élève est affichée à part.
- Un seul « jour travaillé » partout : 10 minutes de temps effectif cumulé dans la journée.
- « En direct » : « Actif sur une page de travail », « Page ouverte, sans geste », « Aucune page de travail ouverte » ; plus d'objectif quotidien inventé ni de « séance moyenne ».
- Correction automatique : nombres lus strictement (décimal, fraction a/b, unité ou % après ; refus de « 0x10 », « 1e3 », des réponses sans chiffre) ; 67 cas vérifiés.
- Textes : plus de « travaille vraiment » ; chaque mesure de temps rappelle sa définition (geste dans les 60 s).

## 0.44 — 25/11/2026
- Site d'essai retiré (décision du propriétaire) : à la première mise à jour, le serveur supprime ce qui avait été installé à côté du site des élèves (conteneurs et base de l'essai, copie de travail, bloc Caddy), sans toucher au site des élèves. Plus de bandeau ni de réglage « essai » dans l'application.

## 0.45 — 25/11/2026
- Parent, « Activité » refaite d'après la maquette validée : la semaine (lundi → dimanche), avec navigation semaine par semaine.
  - « La semaine en 3 lignes » : ce qui a été fait (jours travaillés, temps actif, objectif), un point précis (copie incomplète, révision en retard, semaine sans travail ou questions ratées), une idée concrète liée à ce point ;
  - temps actif jour par jour, calendrier des 4 dernières semaines, anneau de l'objectif, temps par matière et par activité ;
  - « Ce qui a été travaillé » : un cours par ligne (leçon, exercices, évaluation, temps actif), en fiches sur téléphone ;
  - « Questions ratées cette semaine » : la question, la réponse de l'enfant et la bonne réponse ;
  - « À venir » (révisions, prochain cours) et « À regarder ensemble » (faits seulement).
- L'ancien journal reste accessible : « Voir le détail minute par minute ».
- Audit de conformité de la page appliqué avant la mise en ligne : une copie n'est signalée que pour ses questions sans réponse (plus de « copie incomplète » sur une copie remplie) ; une question ratée n'apparaît qu'une fois (dernière copie et dernière série d'exercices de chaque cours) et seulement à 0 point ; minutes affichées cohérentes avec le seuil de 10 min ; répartitions dont la somme fait le total (et 100 %) ; points et révisions en retard datés de la semaine affichée ; jours comptés sur les jours écoulés ; libellés exacts (« 8 justes sur 10 (corrigées par la plateforme) », « page de l'évaluation masquée ») ; sources citées précisément.

## 0.46 — 25/11/2026
Contre-audit de conformité des versions 0.43 à 0.45 : tout ce qui a été relevé est corrigé.
- Exercices : les notes enregistrées avant la 0.43 (qui comptaient l'auto-évaluation) sont recalculées à partir des seules questions corrigées par la plateforme ; libellé « Exercices, meilleure série (corrigés par la plateforme) ».
- Copies : une seule définition partout, sans seuil caché — « copies sans question vide » et, à part, « temps utilisé sur temps accordé » (tiers-temps compris) ; moyennes séparées des copies sans question vide et avec questions vides ; copies en attente comptées par matière.
- Temps de leçon : le même partout (tout le temps actif passé sur la leçon) ; plus de « Temps de leçon correct ».
- Bilan : sous-titre sans « d'où viennent les difficultés » ; les anciens bilans IA (ancienne consigne qui supposait des causes) ne s'affichent plus par défaut et sont signalés ; l'IA ne reçoit plus de codes interprétatifs ; « Réussi / Raté dans les copies » au lieu d'« Acquis / À reprendre ».
- Activité : « Un point précis » porte sur la dernière copie de chaque cours (comme la ligne du cours) ; le total affiché est la somme des barres, et les minutes par cours et par matière en sont une répartition exacte ; la source n'apparaît que sous l'idée qu'elle concerne ; le lien vers le détail garde la semaine ; « réponse attendue » précise les autres formes acceptées et la tolérance ; une adresse de semaine invalide n'affiche plus d'erreur.
- Évolution sur 12 semaines : pas de flèche sur moins de 3 copies de chaque côté ; une semaine où l'activité commence en cours de route n'entre pas dans la comparaison.
- Accueil parent : plus de « points de progrès » (score composite) ; la moyenne des évaluations indique sa période.
- En direct : minutes arrondies vers le bas comme ailleurs ; 30 derniers jours civils ; libellés sans « séance ».
- Correction automatique : « 2² » n'est plus accepté pour 2 ; « 5 m.s-1 » est accepté pour 5.
- Mise à jour du serveur : le nettoyage de l'ancien site d'essai ne garde plus le verrou de mise à jour, et ne recharge Caddy que si le bloc du site des élèves est toujours présent.

## 0.47 — 26/11/2026
- Activité (parent), selon la maquette validée : 3 chiffres seulement (temps de travail face à l'objectif, jours travaillés, temps par matière), puis **ce que l'enfant a fait, jour par jour** : heure, cours, durée, résultat. Filtres Leçons / Exercices / Évaluations.
- **Revoir ensemble** : bouton « Revoir » sur chaque série d'exercices et chaque copie. Chaque question montre la réponse de l'enfant à côté du corrigé, avec les points ; filtre « À revoir » / « Toutes ».
- Depuis une copie, « Modifier la note » ouvre l'écran de correction (motif obligatoire, tracé dans le journal). Les copies notées de « À faire » mènent aussi à « Revoir ».
- Le détail minute par minute reste accessible.

## 0.48 — 26/11/2026
- Pages du parent allégées, selon la maquette validée : chaque page a un rôle et aucun chiffre n'est en double.
  - **Accueil** : ce que fait l'enfant en ce moment, « À faire », la semaine en 2 chiffres, les 3 dernières notes (avec « Revoir »), les cours acquis par matière.
  - **En direct** : maintenant et aujourd'hui seulement (frise de la journée, séances du jour).
  - **Bilan** : matière par matière (notes une par une depuis le 1er septembre, moyenne avec leur nombre, cours acquis, cours à revoir), temps de travail par semaine, puis « Pour aller plus loin » replié : test de positionnement, questionnaire, bilan par l'IA, tous les chiffres détaillés, confidentialité.
- **Passer cette leçon** (élève) : depuis l'accueil ou la leçon, pour n'importe quelle raison, sans aucune sanction (ni points, ni niveau). Le cours suivant est proposé ; le cours passé reste dans « Tous mes cours » et reprend sa place dès que l'élève y revient. Le parent le voit dans l'Activité (« passée pour l'instant »).

## 0.49 — 26/11/2026
- Temps de travail : le délai laisse le temps au brouillon et à la réflexion. Le temps compte tant que la page de travail est visible ; il s'arrête si elle est cachée (autre onglet, fenêtre réduite, écran verrouillé, autre application sur téléphone) ou après 10 minutes sans rien toucher (au lieu de 60 secondes). Réglable par le parent : 5, 10 ou 15 minutes. Pendant une évaluation, aucune fenêtre ne s'ouvre et le chrono de l'évaluation continue.
- Les comparaisons de temps à cheval sur ce changement le disent (note sous les graphiques) et n'affichent plus de flèche.
- « Tu es là ? » n'apparaît plus qu'à ce moment-là, plus au bout de 3 minutes.

## 0.50 — 26/11/2026
- **Révisions espacées**, selon la maquette validée. Une leçon finie est révisée le lendemain, puis à 3, 7, 14, 30 et 60 jours si l'élève a au moins 4 bonnes réponses sur 5. Sinon, retour à 1 jour.
  - Chaque révision pose jusqu'à 5 questions par cours, corrigées tout de suite, prises dans les exercices et les points de contrôle du cours, en commençant par celles revues le moins récemment. Jamais de question de l'évaluation, qui doit rester inconnue.
  - Les leçons déjà finies avant cette version sont programmées à 2 par jour à partir d'aujourd'hui.
  - L'ancienne révision unique (exercices refaits 3 à 30 jours après l'évaluation) est remplacée. La réinitialisation d'un cours efface aussi ses révisions.
  - Au plus 2 cours par jour.
  - L'élève voit « Ta révision du jour » sur son accueil.
  - Le parent voit chaque révision dans le Bilan, avec la règle de calcul, les études sur lesquelles elle repose et ce qui reste une convention. L'Activité a un filtre « Révisions ».
- Dossier scolaire, chiffres précisés :
  - « cours évalués » (au moins une évaluation notée), dont les cours acquis (14/20 ou plus), sur les cours disponibles et sur le programme. Avant, un seul chiffre « acquis / programme » mêlait les cours pas encore publiés.
  - « moyenne des meilleures notes » avec le nombre de cours ;
  - « de travail » avec sa période ;
  - pour le parent, le nombre d'évaluations notées à la place des points de progrès, qui restent visibles pour l'élève.
- Le numéro de version n'est plus visible que pour l'administrateur.

## 0.51 — 26/11/2026
- La mesure ne change pas, seule l'interprétation change. Le temps sans geste (réflexion, brouillon) est du temps de travail. Retirés partout :
  - « Actif / Sans geste » (devenus « Au travail / En pause ») ;
  - « Part du temps actif » ;
  - « X min actives sur Y ouvertes » ;
  - les signaux interprétés du Bilan (leçon « survolée », évaluation « bâclée », « distraction »…).
- Rythme, sans jugement : la part du temps de travail avec un geste dans la minute. Il est affiché dans En direct et dans le détail jour par jour.
- Après 10 minutes sans rien toucher (délai choisi par le parent) : « Tu es là ? » avec un compte à rebours de 60 s. Sans réponse, la séance se ferme, l'élève revient à son accueil et le temps s'arrête à son dernier geste. Jamais pendant une évaluation.
- « Détail minute par minute » simplifié : la trace exacte, une ligne par événement, regroupée par jour, sans pastilles ni « à regarder ensemble ».

## 0.52 — 27/11/2026
- **Message hebdomadaire au parent**, selon la maquette validée. Chaque lundi à partir de 7 h, pour chaque enfant :
  - les faits de la semaine écoulée : temps de travail face à l'objectif, jours travaillés, leçons finies, évaluations notées, révisions ;
  - un seul point à regarder ensemble : la copie (ou la série d'exercices) la plus récente avec des questions fausses ou sans réponse, avec le lien « Revoir » ;
  - une idée liée à ce point.
  - En haut de l'Accueil, avec la page « Messages précédents », et par e-mail.
- E-mails : service d'envoi européen à configurer une fois dans Contenu › E-mails (mot de passe chiffré, chiffrement de la connexion obligatoire).
  - Consentement explicite : dans Mon compte, la case est décochée par défaut, et rien n'est envoyé avant que le parent ait confirmé son adresse par le lien reçu.
  - Désabonnement par un bouton (ouvrir le lien ne suffit pas), et en un clic depuis la messagerie.
  - Le message est figé à sa création : la date d'arrêt des chiffres est indiquée. Les copies encore en correction sont comptées.
- Le numéro de version n'apparaît plus non plus sur la page de connexion.

## 0.53 — 27/11/2026
- **Objectif de temps par jour ou par semaine** (réglage du parent, Enfants › Règles). Par jour : un temps et les jours concernés ; l'objectif de la semaine se calcule tout seul (temps × jours), pour que l'Activité, le Bilan et le message du lundi restent cohérents.
- **L'élève voit où il en est** :
  - sur son accueil, un anneau « Aujourd'hui : 18 sur 30 min » et la semaine en 7 cases ;
  - pendant la leçon, les exercices et les révisions, une barre « Aujourd'hui 18 / 30 min » en haut de l'écran.
- **Mes résultats** (élève) : notes par matière (moyenne et chaque note), « Mes erreurs à reprendre » avec un lien vers la copie ou les exercices, et la semaine (temps, jours où l'objectif est atteint, révisions).
- **Cours déjà faits** :
  - « Revoir ce cours » sur les cours acquis ;
  - une leçon déjà finie se rouvre au début, pour être ré-étudiée, et non plus sur la dernière page.

## 0.54 — 27/11/2026
- **Relecture groupée des cours par Claude** (Contenu) :
  - cocher des cours puis « Exporter pour relecture (1 fichier) », ou « Tout exporter pour relecture » ;
  - un seul fichier contient la consigne pour Claude et les cours (dernière version de chacun, aucune donnée d'élève) ;
  - on le donne à Claude, qui ne renvoie que les cours qu'il a corrigés, puis on importe sa réponse dans « Importer des cours » ;
  - les cours absents de la réponse ne sont pas touchés.
- **Réimport tout ou rien** :
  - si un cours est refusé, aucun n'est enregistré, et l'erreur nomme le cours fautif ;
  - les cours renvoyés sans changement sont ignorés ;
  - les cours corrigés arrivent en brouillon « À relire », ou sont publiés aussitôt si la case est cochée ;
  - l'ancienne version reste toujours dans l'historique.

## 0.55 — 27/11/2026
- **Poids de l'export, avant d'exporter** (Contenu › catalogue) :
  - en cochant des cours, on voit le nombre de cours, la taille du fichier et une estimation en tokens ;
  - une couleur indique si l'export tient dans une conversation Claude, s'il est à la limite, ou s'il est trop gros ;
  - « Tout exporter » affiche aussi son poids total.
- L'export est compact, sans espaces inutiles, donc moins de tokens pour Claude.

## 0.56 — 27/11/2026
- **Refaire un cours déjà fait** (maquette validée le 27/11/2026). Sur un cours acquis, trois choix :
  - **M'entraîner** : 5 questions tirées des exercices et des points de contrôle (jamais du test noté), en commençant par celles qui n'ont pas été vues depuis le plus longtemps. Elles sont corrigées tout de suite, avec l'explication.
  - **Relire la leçon** : depuis le début.
  - **Repasser le test** : avec l'autre sujet, et la date à partir de laquelle c'est possible.
- **L'entraînement ne change rien au reste** : ni la note, ni le niveau, ni le calendrier des révisions espacées. Son temps compte comme du travail.
- **À la fin**, le résultat question par question, un lien vers la partie de la leçon à relire, et « 5 autres questions ».
- **Le parent** le voit dans l'Activité, sous le nom « entraînement (sans note) ».
- **Garde-fous** :
  - l'entraînement et les révisions espacées ne s'ouvrent qu'une fois les exercices remis, sinon leurs corrigés s'afficheraient avant ;
  - pas d'entraînement le jour où la révision du cours est prévue ;
  - en repassant le test, le sujet est toujours différent de la dernière copie, même après une demande annulée ;
  - « Un autre sujet » ne s'affiche que si le cours en a deux ;
  - la date d'une nouvelle tentative est donnée avec l'heure.

## 0.57 — 27/11/2026
- **Durées en HH:MM côté parent**. Par exemple « 01:15 » au lieu de « 75 min » ou de « 1 h 15 ». C'est le cas partout : Accueil, En direct, Activité, Bilan, dossier, copies et message du lundi.
- **Une seule règle de calcul**, pour que les totaux soient justes :
  - les minutes sont toujours arrondies vers le bas, alors que certaines pages arrondissaient au plus proche ;
  - le temps par matière s'additionne exactement au temps total (`src/lib/duration.ts`).

## 0.58 — 27/11/2026
- **Catalogue resserré** (maquette validée le 27/11/2026). Le titre, les chiffres et les filtres tiennent en haut, chaque cours sur une ligne, et les actions groupées sont en bas : 12 cours visibles à l'écran au lieu de 4.
- **Le circuit de relecture affiché en haut** : ① cocher → ② faire relire par Claude → ③ importer sa réponse → ④ vérifier et publier.
- **Panneau « Faire relire par Claude »** :
  - le fichier se télécharge tout seul ;
  - un message à copier pour Claude (ou une autre IA) et un lien vers claude.ai ;
  - on dépose sa réponse au même endroit.
- **Après l'import** :
  - le nombre de cours corrigés et de cours inchangés ;
  - pour chaque cours, les parties qui ont changé (par exemple « Exercices · ex3 ») ;
  - « Comparer » met l'ancien et le nouveau texte côte à côte ;
  - on publie les cours cochés, ou on les laisse dans « À relire », où « Comparer » est aussi disponible.

## 0.59 — 28/11/2026
- **Menu de l'administrateur** : dans le thème par défaut, le nombre affiché dans la pastille (par exemple « À relire ») est de nouveau lisible quand la ligne est sélectionnée.

## 0.60 — 28/11/2026
- **Gérer les niveaux, matières et programmes** (Contenu › Programmes, maquette validée le 28/11/2026) :
  - ajouter un niveau, une matière, un chapitre ou un cours ;
  - renommer, activer, désactiver, supprimer, en cochant plusieurs lignes à la fois ;
  - importer un programme complet depuis un fichier.
- **Désactivé** : invisible pour les élèves (parcours, révisions, entraînement, niveaux proposés aux parents), mais rien n'est effacé et l'administrateur le voit encore, marqué « Désactivé » dans le catalogue.
- **Supprimer** : ce qui n'a jamais servi disparaît. Ce qui a déjà servi (cours rédigés, élève inscrit ou qui a commencé) est seulement désactivé, pour garder les notes et le dossier scolaire. Le message dit ce qui a été fait pour chaque ligne.
- **Rien ne revient à la mise à jour suivante** : ce qui a été renommé, désactivé ou supprimé reste ainsi quand les programmes sont rechargés (migration 024).

## 0.61 — 28/11/2026
- **Niveaux choisis dans une liste** (Contenu › Programmes) : on ajoute un niveau en le choisissant parmi les niveaux scolaires français, du CP à la Terminale, voies générale, technologique et professionnelle, et CAP. On ne tape plus de nom. Seuls les niveaux absents sont proposés.
- L'import d'un programme n'accepte que ces niveaux.
- La classe attendue selon l'âge de l'enfant couvre aussi l'école élémentaire, la Première et la Terminale.

## 0.62 — 28/11/2026
- **Matières choisies dans une liste** (Contenu › Programmes). Chaque niveau a sa liste de matières officielles : école élémentaire, collège, lycée général, technologique et professionnel, CAP. On ajoute une matière en la choisissant ; seules les matières absentes sont proposées.
- Renommer une matière se fait aussi dans la liste du niveau.
- L'import d'un programme refuse une matière hors de la liste, en donnant les matières possibles.

## 0.63 — 28/11/2026
- **Ajout groupé** (Contenu › Programmes) : on coche plusieurs matières de la liste du niveau, ou plusieurs niveaux de la liste des niveaux scolaires, puis « Ajouter (n) ». Un seul clic suffit pour ajouter toutes les matières d'un niveau (« Tout sélectionner »).

## 0.64 — 28/11/2026
- **Schémas dans les cours**. Le format des cours accepte un bloc « figure » : un dessin en SVG écrit dans le cours lui-même, avec sa description et sa légende. Une question d'exercice ou d'évaluation peut aussi avoir son schéma. Le schéma s'affiche dans la leçon, les exercices, l'évaluation, les révisions, l'entraînement, le bilan et la copie vue par le parent.
- **Sécurité** : le schéma est affiché comme une image, donc rien ne peut s'y exécuter. Un SVG contenant un script, un attribut « on… » ou une ressource extérieure est refusé à l'import, et sa taille est limitée.
- **L'IA dessine les schémas nécessaires** : la rédaction, la relecture et la relecture groupée par Claude demandent maintenant les schémas utiles (bête à cornes, figures de géométrie, circuits, schémas de SVT, graphiques). La relecture signale un schéma manquant comme un problème important, et un schéma faux comme bloquant.
- **TG135 « Analyser le besoin et le cahier des charges »** : ajout de la bête à cornes et du diagramme pieuvre du distributeur Croqui.

## 0.65 — 28/11/2026
- **Schémas dans 35 cours de la bibliothèque** : 83 schémas, 59 dans les leçons et 24 dans les exercices et évaluations.
  - Sciences : molécules, atome, ions, tests d'identification, du corps à l'ADN, allèles, mitose.
  - Maths : droites graduées, fractions, arbre de facteurs premiers, Pythagore et racines carrées, avec un triangle pour chaque question qui en décrit un.
  - Technologie : FAST, cycle de vie, bilan carbone.
  - EMC : institutions de la Ve République, trois pouvoirs.
  - Histoire : frises.
  - Français et langues : schémas de phrases, frises des temps, accord du participe passé, place du verbe en allemand, schéma narratif.
- **Vérifications** :
  - chaque schéma a été relu par un relecteur indépendant (exactitude, cohérence avec le cours, aucune réponse donnée), puis corrigé ;
  - en dehors des schémas, seul QG051 change : le dessin du triangle en caractères est retiré, remplacé par la figure.
- Les cours de la bibliothèque se republient automatiquement.

## 0.66 — 28/11/2026
- **Flèches des schémas** : les pointes avaient une taille multipliée par l'épaisseur du trait. Elles étaient énormes et mordaient sur les cadres. Elles ont maintenant une taille fixe dans les 25 cours concernés.

## 0.67 — 28/11/2026
- **Ajouter des matières ou des niveaux, en plus propre** (Contenu › Programmes). Le panneau a un titre et un lien « Tout cocher ». La liste est alignée sur une colonne, chaque ligne se coche en cliquant dessus, et les niveaux sont rangés par cycle. En bas : « n à ajouter », « Annuler » et « Ajouter (n) ». Le panneau se ferme avec Échap ou un clic à côté.
- Comprend les flèches corrigées de la 0.66, qui n'avait pas été mise en ligne.

## 0.68 — 28/11/2026
- **Catalogue : un niveau tout juste ajouté apparaît** dans le choix du niveau, même s'il n'a encore aucun cours. Pour ce niveau, le catalogue indique la marche à suivre : ajouter ses matières, ses chapitres et ses cours dans Programmes, ou importer son programme. Ensuite, chaque cours apparaît ici, prêt à être rédigé.

## 0.69 — 28/11/2026
- **Espace parent plus clair** (maquette validée le 28/11/2026).
- **Accueil** :
  - « Aujourd'hui » : temps du jour face à l'objectif et la semaine en 7 cases, comme ce que voit l'élève ;
  - « À faire pour vous » : chaque copie à valider et chaque demande d'évaluation, avec son bouton ;
  - les dernières notes ;
  - « La suite » : prochain cours, révisions prévues aujourd'hui, cours à revoir, chacun avec sa définition (ⓘ).
  - La liste des cours acquis par matière reste dans le Bilan.
- **Choix de l'enfant** : un point vert sur celui qui travaille en ce moment.
- **Bilan** : les matières avec des notes d'abord, les autres repliées sur une ligne. Les définitions passent derrière « ⓘ ». Révisions et temps par semaine sont côte à côte.
- **Activité** : les jours sans activité qui se suivent tiennent sur une seule ligne.
- Aucun nouvel indicateur : tout ce qui s'affiche existait déjà.

## 0.70 — 28/11/2026
- Programmes : un niveau sans programme affiche « <niveau> n’a pas encore de programme » avec deux chemins (maquette validée) :
  - « Proposer le programme » : l’IA propose le programme officiel (matières de la liste du niveau, chapitres, cours, priorités) ; aucune donnée d’élève envoyée, envoi consigné ;
  - « Télécharger la consigne » pour Claude, puis « Importer sa réponse » (fichier ou texte collé).
- Page « Programme proposé » : tout est coché, on décoche une matière, un chapitre ou un cours ; les matières hors de la liste officielle sont écartées et signalées ; rien n’est ajouté avant « Ajouter les N matières cochées ». Les cours arrivent ensuite dans le catalogue, à rédiger.
- Nouvelle fonction d’IA « Programme d’un niveau » (Contenu › IA), par défaut la même IA que la rédaction des cours.
- Catalogue : un niveau vide renvoie vers « Préparer le programme ».

## 0.71 — 28/11/2026
- Catalogue : les lignes ne se chevauchent plus quand un cours est en cours de rédaction par l’IA. Le statut tient sur une ligne (« Rédaction IA · en attente », détail au survol), le bouton « Préparer la consigne » n’apparaît plus pendant la rédaction, et le résultat de relecture devient « Relu : N problèmes ».

## 0.72 — 28/11/2026
- **Activité de la semaine repliée** (maquette validée le 28/11/2026) :
  - un jour = une ligne (nombre de cours, d’évaluations, temps) ; seul le dernier jour travaillé est ouvert ;
  - dans un jour, un tableau avec une ligne par cours et des colonnes nommées : Leçon, Exercices, Évaluation (et Révision s’il y en a), Temps, avec « Revoir » sous chaque note ;
  - on ouvre un cours pour voir l’heure, la durée et le résultat de chaque étape. Les lettres L / E / É disparaissent. Aucun nouveau chiffre.
- **Faire refaire une évaluation** (validé le 28/11/2026), depuis la copie ou depuis l’Activité :
  - la copie reste dans l’historique avec la mention « à refaire », mais ne compte plus ni dans la meilleure note ni pour « acquis » ;
  - l’élève voit « Ton parent te demande de refaire ce test » (et le mot du parent), refait une série d’exercices, puis l’évaluation sur l’autre sujet, dès le lendemain ou après le délai habituel ;
  - la demande s’annule tant que l’élève n’a rien refait ; tout est consigné dans le journal.

## 0.73 — 28/11/2026
- **Bilan en onglets** (maquette validée le 28/11/2026) : Matières · Temps et révisions · Chiffres détaillés · Tests et questionnaire · Bilan par l’IA · Confidentialité. Plus de longue page où tout est empilé ; chaque onglet a son lien, et les anciens liens (ex. « #confidentialite ») ouvrent le bon onglet. Aucun chiffre ajouté ni retiré.

## 0.74 — 28/11/2026
- Objectif de temps de travail : saisie libre en heures et minutes (par jour de 5 min à 8 h, par semaine de 5 min à 40 h) au lieu d’une liste de valeurs imposées.

## 0.75 — 28/11/2026
- **Réglages de l’enfant rangés** (maquette validée le 28/11/2026) : l’onglet « Règles et thème » devient « Réglages », en quatre parties (Profil scolaire · Temps de travail · Évaluations · Thème), chacune avec son propre bouton « Enregistrer » qui n’enregistre qu’elle.
- Délai avant une nouvelle tentative : saisie libre (1 à 30 jours).
- Lien « Modifier » à côté de l’objectif de temps (Accueil et Activité), qui mène directement à « Réglages › Temps de travail ».

## 0.76 — 29/11/2026
- **Pause demandée par l’élève** (maquette validée le 29/11/2026) : bouton « Pause » en leçon, exercices, révision, entraînement et évaluation ; l’élève choisit une raison (Repas, Besoin d’une pause, On m’appelle, Toilettes, Autre) et peut préciser ; la page est masquée, le temps ne compte pas ; « Reprendre » quand il veut, là où il en était (même après un rechargement).
- **En évaluation**, la pause cache les questions et arrête le chrono (le temps restant est rendu à la reprise) ; réglable par le parent (Réglages › Évaluations, autorisée par défaut). Les pauses apparaissent sur la copie et sont déduites du temps « rendue en … ».
- **Le temps de la journée, pointable** : pour chaque jour de l’Activité et pour aujourd’hui (En direct). Travail, pause demandée, pause automatique et « rien » ; au survol, l’état, les heures exactes, la durée de la zone (zones vides comprises) et l’heure sous le curseur ; zoom automatique sur les heures d’activité ou « Toute la journée » ; liste des pauses demandées avec leur raison.

## 0.77 — 29/11/2026
- Copie : le temps est plafonné au temps accordé (une copie fermée automatiquement à la fin du temps affiche « Rendue à la fin du temps (00:30) » et non plus le temps écoulé jusqu’à son enregistrement) ; le temps hors de la page s’affiche en HH:MM.
- « Faire refaire » possible aussi sur une copie pas encore notée : elle est renvoyée sans note (« non notée, à refaire »), sort des copies à valider, et l’élève refait exercices puis évaluation.

## 0.78 — 29/11/2026
- **Affichage mathématique** (maquette validée le 29/11/2026) : fractions empilées, puissances et formules s’affichent comme en maths partout (leçons, exercices, évaluations, corrigés, copies, « Revoir ensemble », réponses des élèves), avec KaTeX (bibliothèque libre, sans service extérieur). Les contenus ne changent pas : l’écriture au clavier (36/9, (3 × 4)/(5 × 4), 10^-3) est reconnue avec prudence (jamais une date, une unité ni un génotype) ; le LaTeX entre $…$ est accepté. 1 395 formules des cours vérifiées, aucune erreur.
- Règle d’écriture mathématique donnée à l’IA pour les nouveaux cours et les relectures.

## 0.79 — 29/11/2026
- **Saisie mathématique** (maquette validée le 29/11/2026) : en maths, physique-chimie et enseignement scientifique, les réponses courtes et numériques se tapent dans un champ maths : « / » fait une fraction empilée, « ^ » une puissance, et des touches donnent fraction, puissance, √, ×, ÷, −, parenthèses, π, ≤, ≥, ° (clavier maths automatique sur téléphone). La réponse reste enregistrée au clavier (31/9) : la correction automatique la lit comme avant.
- **Brouillon** pour chaque question des évaluations et des exercices : écrire (avec les mêmes touches et un aperçu qui affiche les calculs comme en maths) ou dessiner (souris, doigt, stylet) ; enregistré au fil de l’eau, non noté, jamais envoyé à l’IA ; le parent le voit à côté de la réponse sur la copie et dans « Revoir ensemble ».

## 0.80 — 29/11/2026
- Écriture mathématique : les formules ne se chevauchent plus d’une ligne à l’autre (chaque fraction réserve sa hauteur, un peu d’air autour) ; les choix courts d’un QCM (fractions, nombres) s’affichent côte à côte ; dans les schémas, « 1/4 » seul devient une fraction empilée et une fraction dans une phrase s’écrit en fraction typographique ; les légendes des schémas s’affichent en maths.
- Bilan par l’IA : si la réponse est coupée faute de place, un second essai demande automatiquement un bilan plus court ; la consigne limite désormais la longueur de chaque partie.

## 0.81 — 29/11/2026
- **Connecteur Claude** (Contenu › Connecteur Claude) : Claude rédige et relit les cours directement dans Syllig, avec l’abonnement Claude du propriétaire (sans clé API, sans limite de contexte de Mistral). Dans claude.ai : Réglages › Connecteurs › ajouter l’adresse indiquée, puis autoriser avec un compte administrateur.
- Outils proposés à Claude : liste des niveaux et des cours (sans contenu, à relire, publiés), consigne complète d’un cours avec un exemple, lecture d’un cours, dépôt d’un cours entier ou en trois parties (leçon, exercices, évaluation) ; chaque cours est vérifié par le validateur et arrive en brouillon « À relire », jamais publié sans validation.
- Sécurité : connexion OAuth (PKCE), adresses de retour de Claude seulement, compte administrateur obligatoire, jetons stockés hachés, accès coupable à tout moment ; aucune donnée d’élève accessible ; chaque action de Claude est consignée.

## 0.82 — 29/11/2026
- Contenu › IA : « Claude (connecteur, ton abonnement) » se choisit pour la rédaction et la relecture des cours (et le programme d’un niveau), jamais pour les fonctions qui touchent aux données des élèves (correction, bilan).
- Commander dans Syllig : dans le catalogue, cocher des cours puis « Commander à Claude » (ou « Faire relire par Claude ») ; le serveur ne traite pas ces commandes, elles attendent Claude. Dans claude.ai : « fais le travail en attente de Syllig Study » (nouvel outil « travail en attente », et « terminer une tâche » pour une relecture sans changement).
- Suivi dans Contenu › Connecteur Claude, onglet Commandes : commandée → en cours (Claude a ouvert le cours) → faite (brouillon déposé, lien pour relire), ou « refusé par le validateur : Claude corrige » ; commandes annulables en groupe. La page est en onglets : Commandes, Relier Claude, Connexions, Journal.

## 0.83 — 29/11/2026
- Connecteur Claude : les commandes en attente s’affichent aussi en tête des listes de niveaux et de cours, pour que Claude les trouve même s’il garde l’ancienne liste d’outils (avant de reconnecter le connecteur dans claude.ai).

## 0.84 — 29/11/2026
- Connecteur Claude › Commandes : une case à cocher sur chaque commande (faite et arrêtée comprises), actions groupées « Commander de nouveau » (remet le travail dans la file de Claude), « Annuler » (commandes pas encore faites) et « Retirer de la liste » (commandes terminées ; les cours ne changent pas).
- Catalogue : bouton de ligne plus discret (« Commander » ou « Rédiger », même taille que « Ouvrir »).
- Catalogue : la bulle du titre complet n’est plus coupée (ombre grise au survol) ; elle s’affiche sous le titre, seulement pour les titres longs.
- Catalogue : statut court « Claude · commandée » ; la bulle rappelle quoi dire dans claude.ai.

## 0.85 — 29/11/2026
- Circuit automatique des cours par Claude (maquette validée le 29/11/2026) : rédaction → relecture → correction → relecture… → publication, chaque étape par un agent Claude séparé (contexte neuf, il ne voit que sa mission). Publication automatique quand le relecteur ne relève aucun problème bloquant ni important ; au plus 3 tours (réglable), sinon « Bloqué ». Plus aucune correction à la main.
- Les brouillons déjà écrits et pas encore publiés, et les anciennes commandes, entrent seuls dans le circuit à l’étape où ils sont.
- Connecteur Claude › Circuit : une ligne par cours, une pastille courte (le détail au survol), actions groupées Relancer / Arrêter ; page d’un cours avec ses étapes (relecture dépliable), « Ce qui a changé » et « Revenir à la version d’avant ».
- Outils du connecteur : mission (le travail d’un agent) et deposer_relecture (rapport du relecteur).

## 0.86 — 29/11/2026
- Écrans simplifiés (maquette validée le 29/11/2026) : une ligne par élément, le détail au survol, les actions dans un menu « ⋯ ».
- Programmes : niveaux, matières, chapitres et cours sur une ligne avec un compteur ; « + Ajouter » en haut ; Renommer / Activer / Désactiver / Supprimer dans « ⋯ ».
- Comptes : recherche, onglets Familles / Accès Contenu / Mots de passe, une ligne par famille (dépliable), 50 familles par page.
- IA : onglets Fonctions / Clés / Tâches / Réglages ; rédaction et relecture des cours réunies en une ligne « Cours ».

## 0.87 — 29/11/2026
- Circuit : marche aussi avec un Claude qui a l’ancienne liste d’outils du connecteur (lire_cours donne la mission de relecture ou de correction ; le relecteur peut déposer la version corrigée, relue ensuite par un autre agent ; terminer_tache = rien à corriger).
- Formules : un bloc écrit sur plusieurs lignes s’affiche ligne par ligne.

## 0.88 — 29/11/2026
- Référentiel des règles métier (Contenu › Règles, maquette validée le 29/11/2026) : 160 règles en 10 domaines, chacune avec son fondement (loi, science, choix du propriétaire), l’endroit du code qui l’applique, son test et l’écart éventuel ; vérifié à chaque mise en ligne.
- Révisions ciblées : une question ratée (ou liée à une erreur d’évaluation par sa compétence) revient à 1, 3 puis 7 jours jusqu’à deux réussites de suite, en tête de la révision du jour.
- Petit entraînement : une compétence ratée 2 fois en 14 jours → 5 questions tout de suite, sans note.
- Bilan › Compétences (parent) : par compétence, bonnes réponses au premier essai sur 60 jours, « réussie » à partir de 80 % sur au moins 5 réponses.
- Écarts corrigés : copie « à refaire » exclue de la note précédente et des points de progrès ; pauses retirées des temps envoyés au bilan ; ancien rappel de révision retiré (et « à venir » de l’Activité lit les vraies échéances) ; durées en HH:MM dans le détail minute par minute ; purge des données toutes les 30 minutes ; plus aucun recours à la fenêtre du navigateur pour confirmer.

## 0.89 — 30/11/2026
- Accueil parent, « La semaine de … » : un chiffre court par case (ex. « Évaluations rendues : 15 dont 2 en correction ») ; le détail (notes et cours) au survol, et en petite ligne dans l’e-mail. « Jours travaillés » sans parenthèse, la définition en infobulle (aussi dans l’Activité).

## 0.90 — 30/11/2026
- Pages parent simplifiées (règle « Minimalisme ») : une ligne par élément, le détail (dates, définitions, listes) en infobulle « ⓘ », les actions secondaires dans « ⋯ », des onglets au lieu de blocs empilés. Accueil, À faire, En direct, Activité et son détail, Bilan (Chiffres détaillés en sous-onglets : 28 jours, 12 semaines, par cours), Enfants (ajout dans son onglet), fiche de l’enfant (onglet Ordre), Messages, copies. Aucune information retirée.
- Les infobulles s’ouvrent aussi d’un appui sur téléphone ; deux débordements sur téléphone corrigés (Accueil, Temps et révisions).

## 0.91 — 30/11/2026
- Élève sur téléphone : la touche espace marche dans les réponses de maths (« 3 cm » gardé tel quel, et à la relecture) ; le clavier du téléphone s’ouvre avec la barre de touches maths, jamais le grand clavier virtuel de MathLive.
- En-tête de séance compact sur téléphone (deux lignes fines au lieu de quatre, plus rien ne dépasse) ; pendant la frappe, les barres du haut et du bas se cachent et la question reste visible au-dessus du clavier.
- Rien ne peut élargir la page (formules, schémas, tableaux défilent dans leur cadre, sans réduire le texte).

## 0.92 — 30/11/2026
- Prénom de l’élève écrit joliment à la place du carré à l’initiale (barre du haut, barre latérale) et en grand sur l’accueil ; trois écritures au choix dans « Mon espace » (Calligraphie par défaut, Élégant, Manuscrit), une couleur pleine du thème.
- Plus aucun dégradé dans l’application (règle du propriétaire) : barres, boutons, fonds en couleurs pleines ; un test l’empêche de revenir.
- Nouvelle page de connexion (design du propriétaire) : « Comprendre. S’entraîner. Progresser. », logo, quatre points, livres ; formulaire avec « Voir » et « Rester connecté sur cet appareil » (coché : 30 jours ; sinon jusqu’à la fermeture du navigateur, 12 h au plus). Mot de passe oublié et nouveau mot de passe dans le même cadre.

## 0.93 — 30/11/2026
- Thèmes exclus par le propriétaire : enseignement moral et civique, arts plastiques et éducation musicale désactivés à tous les niveaux ; éducation sexuelle (SVT 4e) , théorie de l’évolution (SVT 3e et Seconde, débuts de l’humanité en 6e) et histoire des religions (6e, 5e, CM1, Seconde) retirés. Ils ne sont plus rédigés, relus ni montrés aux élèves, et ne peuvent plus être commandés.
- Règle permanente pour tous les cours : aucune mention de ces thèmes ni de l’homosexualité, et pudeur des textes et exemples ; les relecteurs classent tout manquement « bloquant ».

## 0.94 — 30/11/2026
- Feu vert du propriétaire avant tout travail : chaque matière, chapitre et cours est « retenu », « écarté » ou « à décider » (Contenu › Programmes, menu « ⋯ » et actions groupées). Rien n’est rédigé, relu ni corrigé sans « retenu » ; un cours écarté disparaît pour les élèves, l’historique est gardé.
- Contrôles automatiques à chaque version déposée, avec preuve datée : calculs refaits par la machine (arithmétique exacte, sans IA), cohérence (QCM, barèmes, sujets équivalents, compétences, doublons), seconde relecture indépendante par l’IA du serveur (Mistral), qui ne voit pas la première. Publication automatique seulement si tout est vert.
- Programme officiel : 1 582 attendus recopiés des textes officiels (6e à 3e, histoire-géographie de seconde), chaque cours du programme rattaché à ses attendus ; la consigne du rédacteur donne les attendus à traiter, les relecteurs vérifient qu’ils sont traités, la machine refuse un attendu inconnu.
- Nouvel écran Contenu › Qualité (À examiner, Cautionnés, Signalés, Retirés ; une colonne courte par contrôle), dossier de preuve de chaque cours, et « Couverture du programme » : ce qui est couvert, ce qui manque, ce qui est hors programme.
- « Signaler une erreur » pour l’élève et le parent ; une question ratée par plus de 80 % des élèves (au moins 10 réponses) est signalée ; « Faire corriger » relance le circuit.
- Trois cours de 6e retirés au titre des thèmes exclus (puberté et reproduction humaine, arbre de parenté, biodiversité passée).

## 0.95 — 05/12/2026
- Téléphone : le défilement au doigt marche de nouveau partout dans une évaluation, des exercices, une leçon et le test de positionnement. Avant, seul le bandeau « questions répondues » faisait défiler : la zone des questions se déclarait « zone qui défile » sans hauteur limitée et bloquait le geste. Elle ne défile plus d'elle-même que sur grand écran ; au changement d'onglet ou de page, le haut est ramené en vue sur téléphone aussi (`src/lib/scroll-top.ts`).
- Test `e2e-telephone.mjs` : aucune zone piège au doigt, et un vrai geste du doigt sur une question de l'évaluation fait défiler (RM-AFF-001).

## 0.96 — 06/12/2026
- Clavier maths sur téléphone (RM-AFF-012) : touches « ← » et « → ». Le clavier du téléphone n'a pas de flèches : une fois dans une fraction, une puissance, une racine ou des parenthèses, on ne pouvait plus en sortir (« 3/4 + 1 » devenait 3/(4+1)). « → » est mise en avant tant que le curseur n'est pas au bout. Les 14 touches tiennent sur deux lignes, toutes visibles, au lieu d'une ligne qui glissait et cachait la fraction ou « → ».
- Une racine d'un seul nombre (√9) était enregistrée « sqrt9 » : elle l'est maintenant « √9 », et se recharge correctement.
- « Faire refaire » (RM-PAR-010) : nouveau choix « immédiatement » (demande du propriétaire). L'élève refait d'abord une série d'exercices, puis l'évaluation s'ouvre sans attendre ; « dès demain » reste proposé par défaut.

## 0.98 — 06/12/2026
- Élève › Mes cours (maquette validée, RM-PAR-018) : tous les cours en ligne, pas seulement les conseillés ; une recherche (titre, chapitre, matière, code) et deux petits filtres, Matière et État ; une ligne par cours, regroupée par matière, avec un état court (Nouveau, ★ Conseillé, Commencé, ✓ Acquis, Bientôt). N'importe quel cours se commence.
- Page d'un cours : les trois étapes en haut, toujours touchables ; la leçon pas faite porte « conseillé d'abord » ; exercices et évaluation s'ouvrent sans avoir fini l'étape d'avant (RM-PAR-001, RM-EVA-001). Restent exigés : une série d'exercices après « Faire refaire », le délai entre deux tentatives, l'accord du parent. Objectifs repliés dans « Ce que je vais savoir ». Sur l'accueil, les trois étapes du cours proposé se touchent aussi.
- Parent › fiche de l'enfant › Cours : la même recherche sur tous les cours, ouverte sur « Commencés » ; actions groupées À faire en premier, Plus tard, Ordre normal, Réinitialiser (sur les seules lignes affichées) et menu « ⋯ » par ligne.

## 0.97 — 06/12/2026
- Élève : revenir en arrière quand il veut (RM-PAR-001). Depuis les exercices, « Relire la leçon » ; avant de commencer l'évaluation, « ① Relire la leçon » et « ② Refaire des exercices » (petits boutons, aussi sur téléphone). Jamais pendant une évaluation commencée.
- Objectif de la semaine (RM-TPS-008) : une fois dépassé, l'élève voit « Objectif de 5 h atteint ✓ (5 h 51) » au lieu de « 5 h 51 sur 5 h ». Un nouveau réglage du parent s'affiche aussitôt (vérifié par le test).

## 0.99 — 06/12/2026
- Cours entièrement par Claude (décision du propriétaire, RM-CRS-029) : rédaction, relecture, seconde relecture, correction et programme d'un niveau sont toujours faits par Claude (connecteur, circuit automatique). Mistral ne sert plus qu'aux corrections de copies et aux bilans, pour que les données des élèves restent en Europe. Dans Contenu › IA, une ligne fixe « Cours… · Claude (connecteur) » remplace le choix.
- Seconde relecture (RM-CRS-024) : faite par un autre agent Claude, qui ne voit pas la première ; une relecture seule ne suffit jamais pour publier. Les anciennes secondes relectures en file sur le serveur sont closes (migration 036).
- « À relire » : nouvelle action groupée « Faire relire par Claude » (les brouillons entrent dans le circuit, publiés si tout est vert).
- Leçons à créer : « Faire rédiger par Claude » ; dans « Déjà traitées », les brouillons prêts se font relire par Claude ou se publient sur place (actions groupées), au lieu du seul « Remettre à créer ».
- Page d'un cours : « Faire relire par Claude » et « Faire corriger par Claude » passent par le circuit. Programmes : la proposition d'un programme se fait par Claude seulement.

## 1.00 — 06/12/2026
- Contenu › Cours : le tunnel des cours (maquette validée, RM-CRS-030). Une seule page dit où en est chaque cours d'un niveau, en cinq étapes : Feu vert → À commander → Chez Claude → À trancher → En ligne, chacune avec son nombre.
- « À faire par vous », numéroté : feu vert à donner, cours retenus à commander (en un clic), cours bloqués ou prêts à trancher, erreurs signalées. Le reste avance seul.
- Chaque cours : une ligne avec la petite barre des étapes (rédaction, 1re relecture, 2e relecture, correction, publication) et où il en est ; à côté, son fil complet et « À vous de décider » ou « Rien à faire de votre côté ».
- Actions groupées selon l'étape : Retenir, Écarter, Commander à Claude, Arrêter, Publier, Relancer un tour, Faire relire par Claude.
- Menu : « Cours » en tête (badge = ce qui attend votre décision) ; « À relire » et « Qualité » ne sont plus dans le menu, on les ouvre depuis le tunnel (Lire le cours, Preuves).

## 1.01 — 06/12/2026
- Activité (parent) : le choix de la semaine devient une seule pièce compacte de taille fixe « ‹ Cette semaine › ». Pour une semaine passée, elle affiche ses dates (« 23 nov. – 29 nov. ») ; un clic au milieu revient à cette semaine. Plus de boutons qui changent de taille.

## 1.02 — 06/12/2026
- Planning de travail (maquette validée, RM-TPS-015 à 021). Dans Réglages › Temps de travail, le parent choisit « Objectif seul » ou « Planning » : un total par semaine et des jours (réparti tout seul, par exemple 3 h sur lundi, mercredi, vendredi = 1 h par jour), puis l'heure de début et la durée de chaque séance.
- Trois cadres : Souple (quand il veut ces jours-là), Cadré, conseillé (la séance s'ouvre à l'heure prévue avec 15 min de marge ; avant la fin, « Quitter » demande confirmation ; le travail en dehors compte en plus), Strict (comme Cadré ; hors séance, seules les révisions sont ouvertes).
- Le temps qui manque à une séance passe à la séance suivante de la semaine (30 min de plus au maximum), si le parent le veut. Exceptions : un jour sans séance ou des vacances, retirées en groupe.
- Élève : carte « Ta séance » sur l'accueil (à venir, « C'est l'heure ! », minutes faites, « Séance faite » et la prochaine) et barre « Séance X / Y min » pendant le travail.
- Parent : dans l'Activité, « Séances faites », « Commencées à l'heure » et le tableau des séances (prévue, commencée, faite, état, reports, hors séances) ; une séance pas commencée 15 min après l'heure est signalée à l'Accueil et dans « En direct ». Uniquement des heures et des durées mesurées.

## 1.03 — 06/12/2026
- Versions des cours horodatées (RM-CRS-031) : arrivée, mise en ligne, retrait (nouveau), et une remise en ligne reprend la date du jour. Les retraits passés ne sont pas connus : laissés vides.
- Contenu › Cours : bouton « Programme | Récents » ; « Récents » classe les cours par dernier changement (version, étape chez Claude) et affiche la date, le classement est gardé en ouvrant un cours. Le fil du cours montre « En ligne · version n » avec sa date.
- Grand écran (RM-AFF-017) : à partir de 1600 px, les pages parent et contenu s'élargissent jusqu'à 1840 px (l'espace élève ne change pas) ; la liste du tunnel montre en plus la matière et le chapitre.
- Contenu › Cours, textes métier clairs : « Choisir les cours à faire écrire : n en attente » (bouton « Choisir ») au lieu de « Donner le feu vert… Décider », et une phrase sous chaque étape qui dit ce qu'on y fait (Retenir = Claude l'écrit, Écarter = jamais montré aux élèves…).

## 1.04 — 06/12/2026
- Contenu › Cours devient une rubrique en trois vues, choisies en haut de chaque page : Avancement (le tunnel), Couverture du programme, Qualité (maquette validée, RM-AFF-019). « Cours » reste allumé dans le menu sur les trois ; le niveau se choisit de la même façon et suit d'une vue à l'autre. Fini la page Couverture cachée derrière un bouton.
- Filtres standard des listes du Contenu (maquette validée, RM-AFF-018) : recherche à la frappe et critères à cocher, plusieurs choix par critère, nombre de lignes sur chaque case, pastilles des choix, « Effacer ». Avancement : Matière, Chapitre, Situation. Couverture : Thème, État. Qualité : Niveau, Matière, Problème.
- Plus d'ombre au survol d'une ligne : l'infobulle d'un titre coupé par « … » s'affiche entière au-dessus de la page.
- Grand écran : la colonne matière · chapitre du tunnel n'apparaît qu'à partir de 1600 px, pour ne pas écraser les titres.
- Couverture du programme en pourcentage (maquette validée, RM-CRS-032) : sous le titre de l'Avancement, « x % du programme écrit » et une barre en quatre parts (en ligne et vérifié, écrit en vérification, prévu, sans cours), calculée sur les attendus du programme officiel, définition affichée. Dans Couverture du programme, la même barre par matière.
- Date de sortie des cours (maquette validée, RM-CRS-031) : le bouton « Programme · Récents » est retiré. En ligne : colonne « Sorti le » (mise en ligne de la version visible, historique des versions au survol) ; À trancher : « Déposé le ». Un clic sur l'en-tête classe du plus récent au plus ancien. Aucune date sur les cours pas encore écrits.

## 1.05 — 06/12/2026
- Ajouter des schémas à un cours sans le réécrire (maquette validée, RM-CRS-033) :
  - Qualité : colonne « Schémas » (nombre de schémas de la version, détail leçon · exercices · évaluation au survol) et critère à cocher « Schémas » (aucun, 1 à 2, 3 et plus).
  - Action groupée « Ajouter des schémas (Claude) » dans Qualité et dans Avancement › En ligne, avec une fenêtre qui dit ce qui change et ce qui ne change pas, et une précision facultative pour Claude.
  - Circuit court : un agent Claude ajoute les schémas ; la machine refuse tout dépôt qui touche à autre chose (texte, exercices, évaluation, barème) ; deux relecteurs indépendants ne jugent que les schémas ; la nouvelle version sort seule si tout est vert, sinon « À trancher ». Le cours reste en ligne pendant ce temps.
  - Fil du cours avec ces étapes ; « Comparer » ne montre que les schémas ajoutés, en vert, tels que l'élève les verra. L'ancienne version est gardée.
- Connecteur Claude : `lire_cours` ne fait plus que lire. Avant, un correcteur qui relisait son dépôt recevait la relecture suivante, qui restait marquée « prise » 90 minutes. Nouvel outil `liberer_tache` pour rendre une tâche qu'on ne doit pas faire ; `travail_en_attente` dit à quelle heure une tâche prise redevient libre. Les tâches verrouillées sont libérées à la mise en ligne.

## 1.06 — 06/12/2026
- Dire à Claude ce qu'il doit revoir (maquette validée, RM-CRS-034) : « Faire relire par Claude » (Avancement › En ligne, dans le fil du cours ou en groupe) et « Faire corriger » (Qualité) acceptent une précision facultative, par exemple « Exercice 6 : prendre le rat au lieu du cheval ».
  - Le circuit reste le même (relecture complète, deux relecteurs indépendants, publication seule si tout est vert) ; chaque relecteur vérifie les points signalés un par un, et un point non réglé empêche la publication.
  - La précision apparaît dans le fil du cours (« Relecture demandée ») ; le cours reste en ligne pendant ce temps.

## 1.07 — 06/12/2026
- Une seule porte pour les cours (maquette validée, RM-AFF-020) : le menu Contenu passe de 10 à 7 entrées et s'ouvre sur « Cours ». Aucune fonction retirée :
  - « Leçons à créer » devient la vue « Leçons proposées » de Cours, avec toutes ses actions.
  - Menu « ⋯ » de Cours : réglages du circuit (venus de Connecteur Claude), importer un cours, export et import manuels (l'ancien Catalogue, gardé pour travailler sans connecteur), programme du niveau.
  - Menu « ⋯ » de chaque cours : « Préparer la consigne » en plus de Lire le cours, Preuves et Circuit en détail.
  - Connecteur Claude ne garde que le branchement : Relier Claude, Connexions, Journal.
  - Les anciennes tâches en échec et les anciennes relectures de l'IA du serveur ne s'affichent plus dans les listes (rien n'est supprimé).
- Correction : un cours « bloqué » qui avait plusieurs brouillons repartait tout seul dans le circuit au passage suivant de Claude, au lieu d'attendre votre décision dans « À trancher ». Seul le dernier brouillon est désormais repris.

## 1.08 — 07/12/2026
- Temps juste entre leçon, exercices et évaluation (RM-EVA-015 à 018, RM-TPS-022) :
  - « Commencer » l'évaluation demande une confirmation (« On commence ? Le chrono part maintenant ») : un mauvais clic ne lance plus rien.
  - « Mauvais clic ? Arrêter » pendant la première minute, tant que rien n'est écrit : l'évaluation ne compte pas (ni note, ni délai, ni numéro de tentative), le prochain essai donne l'autre sujet ; le parent le voit dans l'Activité.
  - Pendant une évaluation, la leçon, les exercices, les entraînements et la révision du jour sont fermés et renvoient vers l'évaluation.
  - Quitter une évaluation en cours ouvre une fenêtre (« Le chrono ne s'arrête pas si tu pars » : Rester / Partir quand même) ; ailleurs, un bandeau « Évaluation en cours · N min · Reprendre ».
  - Une copie remise par le serveur après la fin du temps est signalée au parent comme « remise automatiquement après la fin du temps ».
  - Changer très vite de page ne fait plus perdre les dernières secondes de la page quittée, et rien n'est compté deux fois.

## 1.09 — 07/12/2026
- Téléphone : plus de défilement horizontal sur les pages de connexion, de mot de passe oublié et de nouveau mot de passe (les disques décoratifs dépassaient à droite et rendaient la zone du formulaire défilable de côté). L'accroche « Progresser. » ne laisse plus son point seul sur une ligne (RM-AFF-021).

## 1.12 — 07/12/2026
« Explique-moi autrement » (maquette validée le 07/12/2026).
- Leçon : sous chaque partie, « Explique-moi autrement » ouvre une seconde explication (autre angle, exemple pas à pas, mots plus simples), puis on revient. Après deux erreurs au même point de contrôle, elle est proposée d'office. Rien n'est compté contre l'élève.
- Explications écrites à l'avance par Claude et relues comme le reste du cours ; aucune IA en direct.
- Cours déjà en ligne : action groupée « Ajouter « autrement » (Claude) », sur le modèle des schémas ; rien d'autre ne change, la version en ligne reste visible.
- Contenu › Cours : part des lecteurs qui ont ouvert l'autre explication, par partie ; « trop tôt » sous 8 lecteurs ; précision préremplie pour « Faire relire par Claude ».
- Parent : « autre explication ouverte (1 partie) » dans l'Activité.

## 1.11 — 07/12/2026
Avis des élèves sur les cours (maquette validée le 07/12/2026).
- Fin de leçon : « Tu as compris cette leçon ? » en 5 étoiles, une fois par version en ligne ; à 3 étoiles ou moins, quatre raisons à toucher ; « Plus tard » possible.
- Contenu › Cours : avis et réussite au 1er essai de la version en ligne ; quatre cas (modèle, peu clair, trompeusement facile, exigeant) seulement à partir de 8 élèves différents ; « estimation fragile » sous 30.
- « À faire » : cours peu clairs et trompeusement faciles, avec une précision déjà écrite pour « Faire relire par Claude » (chiffres et questions les plus ratées, aucune donnée d'élève). Rien ne part seul.
- Les cours modèles d'une matière sont donnés en exemple à Claude quand il rédige un cours de la même matière.
- Parent : « notée ★★★★☆ » dans l'Activité ; la question se désactive dans Réglages › Évaluations.
Cours : les étapes sont numérotées a), b), c), jamais 1., 2., 3., pour ne pas confondre un numéro avec un nombre (règle donnée à Claude pour tous les cours).

## 1.10 — 07/12/2026
Contenu › Cours : faire écrire un seul cours (maquette validée le 07/12/2026).
- « Faire écrire ce cours par Claude » : retient et commande en un geste, ce cours seulement (panneau du cours, menu « ⋯ » de la ligne, action groupée). Un cours déjà en ligne ou chez Claude n'est pas touché.
- Recherche sur tout le niveau et toutes les étapes ; chaque ligne dit où en est le cours.
- Niveaux en onglets avec leur nombre de cours ; la page rouvre sur le dernier niveau choisi.
- « Remettre à décider » pour une matière, un chapitre ou un cours (Programmes) et pour une sélection (Cours) : rien n'est désactivé ni supprimé, les cours déjà écrits ou chez Claude restent retenus.
- Cadre « À faire » sans envoi en masse : chaque point mène à sa liste (« ↓ liste ci-dessous » quand elle est déjà affichée).
- Menu « ⋯ » de Cours à trois entrées : Réglages du circuit, Programme du niveau, Travailler sans le connecteur (fichiers).
Grand écran : une seule largeur pour élève, parent et contenu (jusqu'à 1840 px) ; plus aucune page rétrécie ; les longs textes gardent environ 70 caractères par ligne ; planning de travail en deux colonnes.
