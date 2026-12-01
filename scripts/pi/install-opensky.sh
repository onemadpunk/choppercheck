#!/bin/bash
# Run locally with sudo after preparing the private preseed and official package.
set -euo pipefail

if [[ ${EUID} -ne 0 ]]; then
  echo 'Run this installer with sudo on the receiver.' >&2
  exit 1
fi

base_dir=$(cd -- "$(dirname -- "$0")" && pwd)
package="$base_dir/opensky-package/opensky-feeder_arm64.deb"
preseed="$base_dir/opensky.preseed"

test -f "$package"
test -f "$preseed"
(cd "$base_dir" && sha256sum --check opensky-package.sha256)
test "$(dpkg --print-architecture)" = arm64
test "$(dpkg-deb --field "$package" Package)" = opensky-feeder
test "$(dpkg-deb --field "$package" Architecture)" = arm64

if dpkg-query --show --showformat='${Status}' opensky-feeder 2>/dev/null | grep -q 'install ok installed'; then
  echo 'OpenSky is already installed; inspect its configuration before changing it.' >&2
  exit 1
fi
if [[ -d /var/lib/openskyd/conf.d ]]; then
  echo 'Existing OpenSky receiver configuration found; refusing to overwrite it.' >&2
  exit 1
fi

debconf-set-selections < "$preseed"
DEBIAN_FRONTEND=noninteractive dpkg --install "$package"
systemctl is-enabled opensky-feeder.service
systemctl is-active opensky-feeder.service
echo 'OpenSky installed. Verify assigned receiver serial and network acceptance next.'
