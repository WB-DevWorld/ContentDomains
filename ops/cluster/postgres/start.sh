#!/usr/bin/env bash
# Starts one of the three copies of Matlao's database (ops/compose.cluster.yml). `bootstrap` counts
# once, when the first server makes the database; change it later with `patronictl edit-config`.
set -Eeuo pipefail
umask 077
[[ "${NODE_NAME:-}" =~ ^node[1-3]$ ]] || { echo 'NODE_NAME must be node1, node2 or node3' >&2; exit 1; }
[[ "${CLUSTER_PASSWORD:-}" =~ ^[0-9a-f]{64}$ ]] || { echo 'CLUSTER_PASSWORD must be 64 hexadecimal characters' >&2; exit 1; }
[[ "${POSTGRES_USER:?}" =~ ^[a-z_]+$ && "$POSTGRES_USER" != matlao_migrator && "$POSTGRES_USER" != matlao_runtime ]] || { echo 'POSTGRES_USER must be a separate administrator' >&2; exit 1; }
: "${NODE_IP:?}" "${NODE1_IP:?}" "${NODE2_IP:?}" "${NODE3_IP:?}" "${PRIVATE_NET:?}" "${POSTGRES_DB:?}" "${POSTGRES_PASSWORD:?}"
bash /opt/matlao/archive.sh check
# Encrypts what goes between the servers. It proves no identity: the private network and the
# passwords do that, so a certificate made at each start is enough.
openssl req -new -x509 -days 3650 -nodes -subj "/CN=$NODE_NAME" -keyout /tmp/server.key -out /tmp/server.crt 2>/dev/null
quoted() { python3 -c 'import json,sys; print(json.dumps(sys.argv[1]))' "$1"; }
cat > /tmp/patroni.yml <<YML
x-between-servers: &own {sslmode: require, password: "$CLUSTER_PASSWORD"}
scope: matlao
name: $NODE_NAME
restapi:
  listen: 0.0.0.0:8008
  connect_address: $NODE_IP:8008
  authentication: {<<: *own, username: patroni}
etcd3:
  hosts: [$NODE1_IP:2379, $NODE2_IP:2379, $NODE3_IP:2379]
bootstrap:
  dcs:
    # A lost main database is noticed after at most 20 seconds, the shortest Patroni allows.
    ttl: 20
    loop_wait: 5
    retry_timeout: 5
    # A save counts only once another server has it too, and only a server with every such save may
    # take over. Losing one copy does not hold up saves.
    synchronous_mode: quorum
    synchronous_node_count: 1
    maximum_lag_on_failover: 1048576
    # When only the vote is away, the main database goes on while it reaches both copies.
    failsafe_mode: true
    postgresql:
      use_pg_rewind: true
      use_slots: true
      parameters:
        max_connections: 200
        shared_buffers: 512MB
        effective_cache_size: 1536MB
        wal_log_hints: "on"
        # A server that stays away cannot fill the others' disks.
        max_slot_wal_keep_size: 4GB
        wal_keep_size: 512MB
        hot_standby_feedback: "on"
        # Backups may run on a copy.
        max_standby_streaming_delay: 600s
  initdb: [{encoding: UTF8}, {locale: en_US.utf8}, data-checksums]
  post_init: /opt/matlao/first-database.sh
postgresql:
  listen: 0.0.0.0:5432
  connect_address: $NODE_IP:5432
  data_dir: /data/main
  bin_dir: /usr/lib/postgresql/17/bin
  pgpass: /tmp/pgpass
  use_unix_socket: true
  use_unix_socket_repl: true
  basebackup: [{checkpoint: fast}]
  remove_data_directory_on_rewind_failure: true
  remove_data_directory_on_diverged_timelines: true
  authentication:
    superuser: {password: $(quoted "$POSTGRES_PASSWORD"), username: $POSTGRES_USER}
    replication: {<<: *own, username: replicator}
    rewind: {<<: *own, username: rewinder}
  parameters:
    unix_socket_directories: /var/run/postgresql
    ssl: "on"
    ssl_cert_file: /tmp/server.crt
    ssl_key_file: /tmp/server.key
    wal_sender_timeout: 10s
    wal_receiver_timeout: 10s
    # Both the main database and the copies send every change, so a takeover leaves no hole.
    archive_mode: always
    archive_command: 'bash /opt/matlao/archive.sh push "%p"'
    archive_timeout: 5min
  pg_hba:
    # Inside this container: health, backups, a person's maintenance. The administrator has no
    # other way in.
    - local all all trust
    - local replication all trust
    - hostssl replication replicator $PRIVATE_NET scram-sha-256
    - hostssl replication replicator 172.16.0.0/12 scram-sha-256
    - hostssl all rewinder $PRIVATE_NET scram-sha-256
    - hostssl all rewinder 172.16.0.0/12 scram-sha-256
    - hostssl $POSTGRES_DB matlao_runtime,matlao_migrator $PRIVATE_NET scram-sha-256
    - hostssl $POSTGRES_DB matlao_runtime,matlao_migrator 172.16.0.0/12 scram-sha-256
YML
bash /opt/matlao/archive.sh keep &
exec patroni /tmp/patroni.yml
