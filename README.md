# kroki-pele

A [Kroki](https://kroki.io) companion container that renders [Mermaid](https://mermaid.js.org) diagrams with
[Pele](https://pele.run), a small Mermaid renderer from the Obsidian team that needs no browser.

It adds the diagram type `pele` to a self-hosted Kroki. Kroki's own `mermaid` type is unchanged: Pele reads Mermaid's
syntax but has its own layout and style, so its diagrams look different.

## Usage

Third-party companions need Kroki 0.32.0 or later, in `safe` or `unsafe` mode, with
[companion service discovery](https://docs.kroki.io/kroki/setup/third-party-companions/) enabled:

```yaml
services:
  kroki:
    image: yuzutech/kroki
    ports:
      - 8000:8000
    environment:
      KROKI_SAFE_MODE: safe
      KROKI_ENABLE_COMPANION_DISCOVERY: true
      KROKI_COMPANION_REGISTRATION_TOKEN: &token s3cr3t # replace with a secret of your own
    restart: unless-stopped
  pele:
    image: ghcr.io/delanym/kroki-pele
    environment:
      KROKI_COMPANION_REGISTRATION_TOKEN: *token
    depends_on:
      - kroki
    restart: unless-stopped
```

The companion registers itself within a few seconds. Then:

```sh
printf 'flowchart LR\n  A[Mermaid text] --> B[SVG]' |
  curl -H 'Content-Type: text/plain' --data-binary @- http://localhost:8000/pele/svg
```

If you expose Kroki through a reverse proxy, block `/services`, the registration API. Do not publish the companion's
own port.

## Configuration

| Variable | Default | |
| --- | --- | --- |
| `KROKI_GATEWAY_URL` | `http://kroki:8000` | URL of the Kroki gateway. |
| `KROKI_COMPANION_REGISTRATION_TOKEN` | | The gateway's registration token. |
| `KROKI_PELE_ADDRESS` | `pele` | `host[:port]` at which the gateway reaches this companion. It must be a name: the gateway refuses private IP addresses. |
| `KROKI_PELE_PORT` | `8010` | Port to listen on. |
| `KROKI_PELE_HEARTBEAT_INTERVAL_MS` | `30000` | Time between heartbeats. Keep it well under the gateway's `KROKI_COMPANION_HEARTBEAT_TTL_MS`. |
| `KROKI_PELE_WORKERS` | 2 to 4, by CPU | Diagrams rendered at the same time. Others wait. |
| `KROKI_PELE_TIMEOUT_MS` | `5000` | Time a diagram may take to render. |
| `KROKI_PELE_MAX_TEXT_SIZE` | `50000` | Length of the diagram source, in characters. |
| `KROKI_PELE_MAX_BODY_SIZE` | `1048576` | Size of the request body, in bytes. |
| `KROKI_PELE_LINKS` | `true` | Keep links. Pele only allows `http`, `https`, `mailto`, `tel` and relative ones. |
| `KROKI_PELE_IMAGES` | `false` | Keep images. The companion never loads them, but the reader's browser would. |

## Limitations

- SVG only. Pele colors its SVG with CSS variables, which most SVG rasterizers do not support.
- Mermaid's `themeCSS` and most `themeVariables` have no effect. An SVG placed inline in a page can be styled with
  [Pele's CSS variables](https://pele.run/theming); one shown in an `<img>` has the default colors.
- Icons are not drawn, and `$$...$$` shows its TeX source: Pele leaves both to the application.
- Diagram options in the request are ignored.
- Without a browser, Pele estimates the width of text from a built-in table for sans-serif fonts.

## Security

Diagrams are rendered in worker threads with a time and memory limit, and a worker that exceeds either is replaced.
Nothing in a diagram makes the companion read a file or open a connection. The container runs as a non-root user and
works with a read-only file system and no capabilities, as in [docker-compose.yaml](docker-compose.yaml).

## Development

```sh
npm install
npm test            # unit tests
test/smoke.sh       # renders the examples through a real Kroki (needs Docker, curl and xmllint)
```

## Releases

Images are published to `ghcr.io/delanym/kroki-pele` for `linux/amd64` and `linux/arm64`, tagged with the version of
Pele they contain (`1.13.0`). A change to the companion alone adds a suffix (`1.13.0-1`). To release, push the tag with a
`v` in front: `v1.13.0`.

## License

[MIT](LICENSE). Pele is also MIT licensed. This project is not affiliated with Kroki, Mermaid or Obsidian.
