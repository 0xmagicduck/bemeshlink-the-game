# Contribuer

Le dépôt est privé et tous les droits sont réservés. Les règles complètes sont dans [AGENTS.md](AGENTS.md).

1. Partez du dernier `main`, dans une branche `lot/<nom>` ou `fix/<sujet>`.
2. Lancez `npm ci`, `npm run infra:up`, puis `npm run dev`.
3. Avant d'ouvrir la PR : `npm run check`, `npm run test:int`, `npm run test:e2e`.
4. Commits conventionnels, en anglais. Une PR traite un seul sujet.
5. La PR est mergée quand la CI est verte et qu'elle est à jour avec `main`.
