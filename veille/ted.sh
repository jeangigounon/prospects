#!/usr/bin/env bash
# Relève les avis de marchés publics européens (API publique de TED, sans clé) et écrit data/ted.json.
# Réglages dans veille/ted_config.json : codes CPV, pays des acheteurs (ISO à 3 lettres), nombre de jours couverts.
# Lancé chaque matin par GitHub Actions (.github/workflows/veille.yml). Besoin de curl et jq.
set -euo pipefail
cd "$(dirname "$0")/.."

CONFIG=veille/ted_config.json
OUT=data/ted.json
URL=https://api.ted.europa.eu/v3/notices/search

CPV=$(jq -r '.cpv | join(" ")' "$CONFIG")
PAYS=$(jq -r '.pays | join(" ")' "$CONFIG")
JOURS=$(jq -r '.jours' "$CONFIG")
QUERY="classification-cpv IN ($CPV) AND buyer-country IN ($PAYS) AND publication-date>=today(-$JOURS)"

TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

page=1
while [ "$page" -le 10 ]; do
  jq -n --arg q "$QUERY" --argjson page "$page" '{
    query: $q,
    fields: ["publication-number", "notice-type", "notice-title", "buyer-name", "buyer-country", "publication-date", "deadline-receipt-tender-date-lot", "classification-cpv"],
    limit: 100, page: $page, scope: "ACTIVE", paginationMode: "PAGE_NUMBER"
  }' > "$TMP/body.json"
  curl -sS --fail-with-body --retry 3 --retry-delay 5 -X POST "$URL" -H "Content-Type: application/json" -d @"$TMP/body.json" -o "$TMP/page-$page.json"
  count=$(jq '.notices | length' "$TMP/page-$page.json")
  [ "$count" -lt 100 ] && break
  page=$((page + 1))
done

# Un champ TED est une chaîne, une liste, ou un objet par langue : on en tire un texte, en français de préférence.
jq -s --arg now "$(date -u +%Y-%m-%dT%H:%M:%SZ)" --argjson jours "$JOURS" '
  def texte: if type == "object" then (.fra // .eng // .nld // .deu // (to_entries | first | .value)) | texte
             elif type == "array" then map(texte) | unique | join(", ")
             elif . == null then ""
             else tostring end;
  {
    generatedAt: $now,
    jours: $jours,
    notices: ([ .[].notices[]
      # Avis de marché (cn-…) et avis de pré-information (pin-…) : les avis d attribution ne sont pas des opportunités.
      | select((."notice-type" // "") | test("^(cn|pin)"))
      | {
          numero: ."publication-number",
          nature: (if (."notice-type" | startswith("pin")) then "Pré-information" else "Avis de marché" end),
          titre: (."notice-title" | texte),
          acheteur: (."buyer-name" | texte),
          pays: (."buyer-country" | texte),
          publie_le: ((."publication-date" // "")[0:10]),
          echeance: ((."deadline-receipt-tender-date-lot" // []) | if type == "array" then map(.[0:10]) | min // "" else .[0:10] end),
          cpv: ((."classification-cpv" // []) | unique),
          lien: "https://ted.europa.eu/fr/notice/-/detail/\(."publication-number")"
        } ]
      | unique_by(.numero) | sort_by(.publie_le) | reverse)
  }' "$TMP"/page-*.json > "$TMP/out.json"

mkdir -p data
mv "$TMP/out.json" "$OUT"
echo "$(jq '.notices | length' "$OUT") avis écrits dans $OUT"
