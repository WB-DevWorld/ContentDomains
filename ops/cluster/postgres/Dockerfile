# PostgreSQL 17 with Patroni, which chooses the main database, takes over when it is lost and brings
# a returned server back as a copy (M-217), and wal-g, which keeps every change in another region.
# Published by .github/workflows/three-servers.yml; servers never build it.
# Python comes ready-made from its own image (the same Debian release), so nothing needs apt.
FROM python:3.13-slim-bookworm AS patroni
RUN pip install --no-cache-dir "patroni[etcd3]==4.1.6" "psycopg2-binary==2.9.11"

FROM postgres:17-bookworm
COPY --from=patroni /usr/local /usr/local
ADD https://github.com/wal-g/wal-g/releases/download/v3.0.11/wal-g-pg-22.04-amd64.tar.gz /tmp/wal-g.tar.gz
RUN tar -xzf /tmp/wal-g.tar.gz -C /tmp && install -m 0755 /tmp/wal-g-pg-22.04-amd64 /usr/local/bin/wal-g && rm /tmp/wal-g* \
  && ldconfig && patroni --version && wal-g --version
COPY ops/init-database.sh ops/cluster/postgres/start.sh ops/cluster/postgres/first-database.sh ops/cluster/postgres/archive.sh /opt/matlao/
RUN chmod 0755 /opt/matlao/*.sh && mkdir -p /data && chown postgres:postgres /data
USER postgres
VOLUME /data
# Patroni hands over and stops PostgreSQL cleanly on this signal.
STOPSIGNAL SIGTERM
ENTRYPOINT ["/opt/matlao/start.sh"]
