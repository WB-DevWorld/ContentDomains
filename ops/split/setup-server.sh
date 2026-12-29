#!/usr/bin/env bash
# First set-up of one of matlao.com's servers (Ubuntu 24.04, new and empty; M-217). Paste it
# as the instance's start script, the same for all of them, or run it once as root. Safe to run again.
# Keys only for SSH, both cards right, nothing public but SSH, swap, clock, Docker, Matlao's folders.
# Holds no address and no secret: fill in ADMIN_ADDRESSES when pasting, never in this public file.
# Its log: /var/log/matlao-setup.log
set -Eeuo pipefail
exec > >(tee -a /var/log/matlao-setup.log) 2>&1
PRIVATE_NET="${PRIVATE_NET:-10.78.0.0/24}"
ADMIN_ADDRESSES="${ADMIN_ADDRESSES:-}" # who may use SSH, separated by spaces; empty: anyone with the key

[ -s /home/ubuntu/.ssh/authorized_keys ] || { echo 'no SSH key found: stopping before anything is closed'; exit 1; }
install -d -m 700 /root/.ssh
# Ubuntu's own line for root only says to use the other account, so that file is replaced. Later runs
# only add: Dokploy's key and any other key stay.
if [ ! -s /root/.ssh/authorized_keys ] || grep -q 'Please login as the user' /root/.ssh/authorized_keys; then
  install -m 600 /home/ubuntu/.ssh/authorized_keys /root/.ssh/authorized_keys
fi
printf '%s\n' 'PasswordAuthentication no' 'KbdInteractiveAuthentication no' 'PermitRootLogin prohibit-password' > /etc/ssh/sshd_config.d/00-matlao.conf
# Ubuntu 24.04 starts SSH on demand, so at the first start its run folder does not exist yet and the
# check would fail. Stopped, SSH reads the new file when it starts.
install -d -m 755 /run/sshd
sshd -t
! systemctl -q is-active ssh || systemctl reload ssh

# The public card stays the way out: a gateway may announce itself on the private
# one and make the server unreachable (CETECH Medusa, 24 December 2026).
prefix="${PRIVATE_NET%.*}."
private="$(ip -4 -o addr show | awk -v p="$prefix" 'index($4,p)==1{print $2;exit}')"
if [ -z "$private" ]; then
  for path in /sys/class/net/*/device; do
    [ -e "$path" ] || continue
    card="$(basename "$(dirname "$path")")"
    ip -4 -o addr show dev "$card" | grep -q . || private="$card"
  done
fi
[ -n "$private" ] || { echo 'no private network card: attach the private network and run this again'; exit 1; }
printf 'network:\n  version: 2\n  ethernets:\n    %s:\n      dhcp4: true\n      dhcp4-overrides: {use-routes: false, use-dns: false}\n' "$private" > /etc/netplan/90-matlao-private.yaml
chmod 600 /etc/netplan/90-matlao-private.yaml
netplan apply

ufw default deny incoming
ufw default allow outgoing
if [ -n "$ADMIN_ADDRESSES" ]; then
  for a in $ADMIN_ADDRESSES; do ufw allow from "$a" to any port 22 proto tcp; done
else ufw allow 22/tcp; fi
ufw allow from "$PRIVATE_NET"
ufw --force enable

if [ ! -f /swapfile ]; then fallocate -l 4G /swapfile; chmod 600 /swapfile; mkswap /swapfile; swapon /swapfile; echo '/swapfile none swap sw 0 0' >> /etc/fstab; fi
echo 'vm.swappiness=10' > /etc/sysctl.d/90-matlao.conf
sysctl -q --system
timedatectl set-timezone UTC
timedatectl set-ntp true

export DEBIAN_FRONTEND=noninteractive
if ! command -v docker >/dev/null; then
  apt-get update
  apt-get install -y ca-certificates curl git gpg python3
  install -d -m 0755 /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  # shellcheck disable=SC1091
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" > /etc/apt/sources.list.d/docker.list
  apt-get update
  apt-get install -y docker-ce docker-ce-cli containerd.io docker-compose-plugin
  # An update of Docker restarts everything: a person does it.
  apt-mark hold docker-ce docker-ce-cli containerd.io
fi
# The code and the settings come from Dokploy. Here stay two days of backups and the backup's passphrase.
install -d -m 700 /etc/matlao /opt/matlao-prod/{backups,state}
echo "set-up finished $(date -u)"
