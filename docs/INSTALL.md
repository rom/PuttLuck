# Putt Luck: installation

Putt Luck is one static binary with the whole web client inside. There is
nothing else to install on the server, and nothing at all on the players'
devices except a web browser.

- [Try it](#1-try-it)
- [Install as a hardened service](#2-install-as-a-hardened-service)
- [TLS certificates](#3-tls-certificates)
- [In the arcade launcher](#4-in-the-arcade-launcher)
- [Behind a reverse proxy](#5-behind-a-reverse-proxy)
- [Troubleshooting](#6-troubleshooting)

## 1. Try it

You need Go 1.24 or newer to build. Node.js is only needed for the client tests.

```bash
make build
```

```bash
./bin/puttluck
```

Open <http://localhost:8098/>. Phones and tablets on the same network use the
computer's address instead of `localhost`. Another port:

```bash
./bin/puttluck -port 9000
```

**Browsers:** current versions of Firefox, Chrome, Edge and Safari. The 3D view
needs WebGL 2; without it the game switches to the 2D view by itself.

Always build with `make build` (or `CGO_ENABLED=0`): a cgo build runs, but
cannot use every part of the sandbox.

## 2. Install as a hardened service

On Linux with systemd:

```bash
make build
```

```bash
sudo scripts/install.sh
```

The installer

- creates the system user `puttluck`;
- installs `/usr/local/bin/puttluck`;
- creates `/etc/puttluck/config.json` from `configs/puttluck.json`;
- creates `/var/lib/puttluck` for the top 10 and shared courses;
- installs and starts `puttluck.service`;
- loads the SELinux module or the AppArmor profile, whichever the system uses.

Run it again to upgrade: configuration and data are kept. `--dry-run` shows
what it would do and `--help` lists the options.

```bash
journalctl -u puttluck -f
```

One of the first lines tells which parts of the sandbox are active, for example
`sandbox: user=unchanged no_new_privs=on caps=dropped landlock=abi6 seccomp=on`.
[SECURITY.md](SECURITY.md) explains each part and how to check it.

### Another port

1. Change `port` in `/etc/puttluck/config.json`.
2. Add the port to the unit with `sudo systemctl edit puttluck`, because the
   unit only lets the server bind the ports it lists:

   ```ini
   [Service]
   SocketBindAllow=tcp:9000
   ```

3. With SELinux, label the port:

   ```bash
   sudo deploy/selinux/build.sh -p 9000
   ```

4. Restart:

   ```bash
   sudo systemctl restart puttluck
   ```

For ports below 1024, also follow the comments about `CAP_NET_BIND_SERVICE` in
the unit file. The server gives the capability up as soon as the port is open.

### Remove it

```bash
sudo scripts/uninstall.sh
```

`--purge` also deletes the configuration, certificates and scores.

## 3. TLS certificates

### Self-signed (home network, testing)

```bash
sudo scripts/gen-selfsigned.sh -n golf.lan,192.168.1.20
```

This writes `/etc/puttluck/tls/cert.pem` and `key.pem` (as a normal user:
`./tls/`). Set `tlsCert` and `tlsKey` in the configuration to these files and
restart. Browsers warn until you accept the certificate or import `cert.pem`.

### Let's Encrypt

The server must be reachable from the internet on port 80.

1. Allow ports 80 and 443 in the unit file, as described above.
2. Start once with a self-signed certificate and these settings:

   ```json
   {
     "port": 443,
     "httpRedirectPort": 80,
     "tlsCert": "/etc/puttluck/tls/cert.pem",
     "tlsKey": "/etc/puttluck/tls/key.pem",
     "acmeWebroot": "/var/lib/puttluck/acme",
     "dataDir": "/var/lib/puttluck"
   }
   ```

3. Get the real certificate:

   ```bash
   sudo scripts/letsencrypt.sh -d golf.example.com -m you@example.com
   ```

The script uses certbot. Renewals are installed and loaded without a restart.
Use `--staging` while you test, and `--standalone` if you cannot use the webroot.

## 4. In the arcade launcher

Putt Luck fits the [arcade launcher](https://github.com/rom/arcadelauncher):

1. Copy the binary to `puttluck/puttluck` in the launcher's games directory, or
   let the launcher build it from the entry's `source`.
2. Add `deploy/arcade/catalog-entry.json` to `games` in the launcher's
   `arcade.json`.
3. Copy `deploy/arcade/puttluck.jpg` to `web/img/covers/` of the launcher.

The launcher then starts the game on a private port, checks `/healthz`, reads
the best scores from `/api/scores?difficulty=all` and opens the game in the
launcher's language. The game knows that it is inside the arcade: the title
and pause menus have an **Exit** button that goes back to the launcher, and the
launcher's own ways out (such as holding Esc) work too. A finished round is
reported to the launcher, and gamepads are read by the game itself.

On its own the game has no Exit button, unless you set `-exit-url`.

## 5. Behind a reverse proxy

The client only uses relative addresses, so any path works. For nginx:

```nginx
location /golf/ { proxy_pass http://127.0.0.1:8098/; proxy_set_header X-Forwarded-For $remote_addr; }
```

Start the server with `-listen 127.0.0.1 -trusted-proxies 127.0.0.1/32,::1/128`,
so that rate limits count the players and not the proxy. To show the game
inside a page on another site, add that site to `-frame-ancestors`.

## 6. Troubleshooting

| Symptom | What to do |
|---|---|
| `bind: permission denied` or `operation not permitted` | the port is below 1024, or not in the unit's `SocketBindAllow=`; see [Another port](#another-port) |
| the log says `landlock=off` | the kernel is older than 5.13 or was started without Landlock, or the binary was built with cgo; the game still runs |
| the server refuses to start with `-sandbox-strict` | the log names the part that is not available |
| no sound | browsers allow sound only after the first click or key press; then check M and the volumes in Settings |
| slow or jerky | Settings → Graphics: lower the quality, or press V for the 2D view |
| `429 Too Many Requests` | many players share one address: raise `-rate-limit` and `-max-rounds-per-ip`, or set `-trusted-proxies` for your proxy |
| scores are not saved | the data directory must be writable for the service user; the log says why |
| blank inside another site's frame | add that site to `-frame-ancestors` |
