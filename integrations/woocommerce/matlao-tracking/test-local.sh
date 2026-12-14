#!/usr/bin/env bash
# Local end-to-end check of the Matlao tracking plugin (M-117 addendum). Needs Docker and a
# built apps/api. Starts WordPress + WooCommerce (from the GitHub release zip) and Postgres,
# runs the Matlao API against them, buys through a Matlao click, refunds, and prints what
# Matlao recorded. Everything here is throwaway: containers are named e2e-*.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd); API=$(cd "$HERE/../../../apps/api" && pwd); WORK=$(mktemp -d)
TOKEN=mts_localtesttoken000000000000000000; OWNER=11111111-1111-4111-8111-111111111111
STORES='[{"key":"wighouse","kind":"woocommerce","mode":"redirect","label":"Wig House","url":"http://localhost:8088"}]'
DB=postgres://postgres:pw@127.0.0.1:55432/matlao
curl -sSL -o "$WORK/woocommerce.zip" https://github.com/woocommerce/woocommerce/releases/latest/download/woocommerce.zip
docker network create e2e >/dev/null 2>&1 || true
docker rm -f e2e-pg e2e-db e2e-wp >/dev/null 2>&1 || true; docker volume rm -f wpfiles >/dev/null 2>&1 || true
docker run -d --name e2e-pg -e POSTGRES_PASSWORD=pw -e POSTGRES_DB=matlao -p 55432:5432 postgres:16 >/dev/null
docker run -d --name e2e-db --network e2e -e MARIADB_ROOT_PASSWORD=pw -e MARIADB_DATABASE=wp -e MARIADB_USER=wp -e MARIADB_PASSWORD=wp mariadb:11 >/dev/null
docker run -d --name e2e-wp --network e2e --add-host=host.docker.internal:host-gateway -p 8088:80 -e WORDPRESS_DB_HOST=e2e-db -e WORDPRESS_DB_USER=wp -e WORDPRESS_DB_PASSWORD=wp -e WORDPRESS_DB_NAME=wp -v wpfiles:/var/www/html wordpress:php8.3-apache >/dev/null
sleep 15
wp() { docker run --rm --network e2e -v wpfiles:/var/www/html -v "$WORK:/zips" -v "$HERE:/plugin" -u 33:33 -e WORDPRESS_DB_HOST=e2e-db -e WORDPRESS_DB_USER=wp -e WORDPRESS_DB_PASSWORD=wp -e WORDPRESS_DB_NAME=wp wordpress:cli-php8.3 php -d memory_limit=512M /usr/local/bin/wp "$@"; }
wp core install --url=http://localhost:8088 --title=WigHouse --admin_user=admin --admin_password=local-only --admin_email=admin@example.test --skip-email
wp plugin install /zips/woocommerce.zip --activate
docker run --rm -v wpfiles:/var/www/html -v "$HERE:/plugin" alpine sh -c 'mkdir -p /var/www/html/wp-content/plugins/matlao-tracking && cp /plugin/matlao-tracking.php /var/www/html/wp-content/plugins/matlao-tracking/ && chown -R 33:33 /var/www/html/wp-content/plugins/matlao-tracking'
wp plugin activate matlao-tracking; wp rewrite structure '/%postname%/' --hard
wp option update woocommerce_currency GHS; wp option update woocommerce_default_country GH; wp option update woocommerce_coming_soon no
wp option update woocommerce_cod_settings '{"enabled":"yes","title":"Cash on delivery"}' --format=json
PRODUCT=$(wp wc product create --name="Lace wig" --type=simple --regular_price=1250.00 --status=publish --user=admin --porcelain)
wp option update matlao_tracking_api_url http://host.docker.internal:4000; wp option update matlao_tracking_store_key wighouse; wp option update matlao_tracking_token "$TOKEN"
(cd "$API" && DATABASE_URL=$DB node dist/migrate.js)
psql "$DB" -q <<SQL
INSERT INTO accounts(id,kind,display_name) VALUES ('$OWNER','personal','Wig House owner');
INSERT INTO wallet_entries(id,account_id,kind,amount_minor,currency,reference_type,reference_id,simulated,note) VALUES (gen_random_uuid(),'$OWNER','top_up',20000,'GHS','local_test','e2e-1',true,'local top-up');
INSERT INTO shop_store_terms(store_key,owner_account_id,monthly_fee_minor,sale_rate_kind,sale_rate_value,out_model,click_rate_kind,click_rate_value,tracked_rate_kind,tracked_rate_value,tracking_token_hash)
VALUES ('wighouse','$OWNER',5000,'percent',0,'both','percent',100,'percent',500,'$(printf %s "$TOKEN" | sha256sum | cut -d' ' -f1)');
SQL
export DATABASE_URL=$DB NODE_ENV=development MATLAO_SHOP_LEGACY_WOO=off MATLAO_SHOP_STORES=$STORES
(cd "$API" && timeout 40 node dist/worker.js >/dev/null 2>&1 || true)   # renews the monthly fee from the wallet
(cd "$API" && PORT=4000 node dist/main.js > "$WORK/api.log" 2>&1 & echo $! > "$WORK/api.pid"); sleep 6
LOC=$(curl -s -o /dev/null -D - "localhost:4000/api/out/store/wcs-wighouse-$PRODUCT" | grep -i ^location | cut -d' ' -f2 | tr -d '\r'); echo "Matlao sent the buyer to $LOC"
J="$WORK/jar"; curl -s -c "$J" -b "$J" -o /dev/null "$LOC"
NONCE=$(curl -s -c "$J" -b "$J" -D - -o /dev/null localhost:8088/wp-json/wc/store/v1/cart | grep -i '^nonce:' | cut -d' ' -f2 | tr -d '\r')
curl -s -c "$J" -b "$J" -H "Nonce: $NONCE" -H 'Content-Type: application/json' -d "{\"id\":$PRODUCT,\"quantity\":1}" localhost:8088/wp-json/wc/store/v1/cart/add-item >/dev/null
A='{"first_name":"Esi","last_name":"Buyer","address_1":"1 Ring Rd","city":"Accra","state":"AA","postcode":"","country":"GH","email":"esi@example.test","phone":"0200000000"}'
ORDER=$(curl -s -c "$J" -b "$J" -H "Nonce: $NONCE" -H 'Content-Type: application/json' -d "{\"billing_address\":$A,\"shipping_address\":$A,\"payment_method\":\"cod\"}" localhost:8088/wp-json/wc/store/v1/checkout | python3 -c 'import json,sys;print(json.load(sys.stdin)["order_id"])')
sleep 2; wp wc shop_order update "$ORDER" --status=refunded --user=admin --porcelain >/dev/null; sleep 2
psql "$DB" -c "SELECT kind,amount_minor,status FROM shop_store_charges ORDER BY created_at" -c "SELECT external_order,total_minor,commission_minor,status FROM shop_store_conversions"
kill "$(cat "$WORK/api.pid")"
