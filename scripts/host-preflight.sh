#!/usr/bin/env bash
set -euo pipefail
# Read-only host inventory. Do not print container environments or secret stores.
printf 'Host: '; hostname
printf 'User: '; id -un
printf 'Disk availability:\n'; df -h /
printf 'Memory availability:\n'; free -h
printf 'Docker version:\n'; docker --version
printf 'Compose version:\n'; docker compose version
printf 'Existing named stacks:\n'; docker ps --format '{{.Names}} {{.Image}} {{.Status}}'
printf 'Dokploy routing network:\n'; docker network inspect dokploy-network --format '{{.Name}} {{.Driver}}'
printf 'Current listeners:\n'; ss -ltn

