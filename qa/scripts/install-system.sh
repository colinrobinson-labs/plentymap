#!/usr/bin/env bash
# Installs Chromium's system libraries and the Noto fonts the screenshots depend on.
# apt mirrors on the runners sometimes stall for many minutes. So:
#   1. if the workflow restored saved .deb files into $DEBS, install those with no network at all;
#   2. otherwise (or if that fails) fetch from apt, 3 tries of 4 minutes, clearing any stuck apt between tries,
#      and keep the downloaded .deb files in $DEBS so the workflow can cache them for next time.
set -u
DEBS="${DEBS:-$HOME/apt-debs}"
FONTS="fonts-noto-core fonts-noto-cjk"
mkdir -p "$DEBS"
ok() { echo "system libraries and fonts: $1"; exit 0; }

if ls "$DEBS"/*.deb >/dev/null 2>&1; then
  if sudo timeout 300 dpkg -i --skip-same-version "$DEBS"/*.deb > /tmp/apt.log 2>&1; then ok "installed from cache"; fi
  echo "::warning::cached packages didn't install cleanly; falling back to apt"; tail -n 5 /tmp/apt.log
fi

# keep what apt downloads (some images delete it after each install)
echo 'APT::Keep-Downloaded-Packages "true"; Binary::apt::APT::Keep-Downloaded-Packages "true";' | sudo tee /etc/apt/apt.conf.d/99keep-debs >/dev/null
sudo rm -f /etc/apt/apt.conf.d/docker-clean
sudo rm -f /var/cache/apt/archives/*.deb
for i in 1 2 3; do
  if timeout 240 npx playwright install-deps chromium > /tmp/apt.log 2>&1 \
     && sudo timeout -k 10 240 apt-get install -y -q -o DPkg::Lock::Timeout=60 -o Acquire::Retries=3 -o Acquire::http::Timeout=30 $FONTS >> /tmp/apt.log 2>&1; then
    cp /var/cache/apt/archives/*.deb "$DEBS"/ 2>/dev/null || true
    ok "installed from apt ($(ls "$DEBS" | wc -l) packages kept for the cache)"
  fi
  echo "::warning::apt try $i stalled or failed. Last lines:"; tail -n 5 /tmp/apt.log
  sudo pkill -x apt-get || true; sudo pkill -x dpkg || true; sleep 3
  sudo dpkg --configure -a || true
done
exit 1
