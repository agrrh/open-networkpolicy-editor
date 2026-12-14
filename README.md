# Open NetworkPolicy Editor

A visual editor for standard `NetworkPolicy` objects (`networking.k8s.io/v1`) -
a clone of [editor.networkpolicy.io](https://editor.networkpolicy.io). The policy
is assembled "from blocks" on a clear diagram, and its state lives in the URL:
the result can be saved as a link and opened somewhere else.

The whole application is a **single HTML file** (`index.html`): no build step, no
external dependencies, libraries inlined (js-yaml 4.1.0, Prism 1.29.0).

## Usage

The main scenario is the hosted version:
[https://agrrh.github.io/open-networkpolicy-editor/](https://agrrh.github.io/open-networkpolicy-editor/)

You can also host it yourself or just open it from the filesystem (`file://`):
the whole app is a single `index.html` file, no server required.

## Features

- **Traffic diagram**: "3 blocks on the left (Ingress) -> target Pod -> 3 blocks
  on the right (Egress)". Zones: Outside cluster / In Namespace / In Cluster. Any
  change to the policy redraws the diagram and the arrows instantly.
- **Rules**: each zone has a "+ Add rule" button with a template menu (any
  endpoint, CIDR, any pod, specific pods, namespace, Kubernetes DNS, etc.). Each
  rule chip can be edited or removed.
- **Selectors**: `namespaceSelector` / `podSelector` (matchLabels +
  matchExpressions: In / NotIn / Exists / DoesNotExist), `ipBlock` with `except`.
  A rule's signs are shown as pills with a prefix: `pod:foo=bar`,
  `pod:foo in [bar,baz]`, `cidr:10.0.0.0/8`, `!cidr:10.0.0.0/24`.
- **Ports**: a single text field in the rule modal (`80/tcp, 53/udp`); the chip
  shows a ports pill, and a rule without ports shows `0/any`.
- **policyTypes**: Ingress/Egress toggles (locks on the central card). When a
  direction is closed, the default targets are highlighted as deny.
- **Target Pod**: a card with name, namespace and podSelector (visual editor on
  click); the selector is shown with the same pills as in the rule chips.
- **YAML panel**: two-way sync with the diagram, syntax highlighting, line
  numbers, parse-error display; the height can be adjusted by dragging the
  resizer.
- **URL sync**: the policy is base64url-encoded into the `np` GET parameter (via
  `history.replaceState`). Buttons: **Reset**, **Copy link**, **Download** (save
  the YAML file). On `file://` the address bar is not updated (replaceState is
  unavailable), but the **Copy link** button still works as usual and copies the
  link to the clipboard.
- The UI is in English; code comments and internal documentation are in Russian.

## Limitations (conscious non-goals)

- One policy at a time (multi-document YAML is not supported).
- No Cilium/CiliumNetworkPolicy, no L7 rules (HTTP/FQDN), no ICMP.
- No cluster connection / kubectl / api-server validation.

## Development

Tests run on `node:test` + [jsdom](https://github.com/jsdom/jsdom) (no browser
needed): 113 tests covering the data model, diagram, modals, YAML panel, URL
exchange and validation.

```bash
npm install   # jsdom (dev dependency)
npm test      # node --test
```

Node requirements - the same as jsdom 31: `^22.22.2 || ^24.15.0 || >=26.0.0`.

### Structure

```
index.html    - the whole application (markup, CSS, JS, inlined libraries)
tests/        - tests (*.test.mjs) + harness/fixtures/helpers
```
