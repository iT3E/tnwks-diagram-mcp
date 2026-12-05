# tnwks-diagram-mcp

The diagram server of the agents of the tnwks agent platform. It renders one Excalidraw scene to SVG and PNG with the exporter of the coe-diagram kit of tnwks-coe: Excalidraw's own exportToSvg in headless Chromium. It serves MCP over Streamable HTTP, behind the MCP gateway of tnwks-ops. An agent sandbox has Python and no Node: draw.py build writes the scene there, and this server draws it.

## The contract

| Item    | Value                                                                               |
| ------- | ----------------------------------------------------------------------------------- |
| Port    | 8080. /mcp is MCP (stateless), /healthz is the probe                                |
| Tools   | render (scene, kit_stamp, scale, crop, want) and kit. Both read only                |
| Writes  | only /tmp. The root file system can be read-only                                    |
| Network | none out. The scene comes in the request; the fonts and the bundle are in the image |
| User    | 1000:1000                                                                           |
| Memory  | at most 640 MiB while Chromium renders (memory.peak). One render at a time          |
| Request | at most 2 MiB, the buffer of the gateway                                            |

render answers a JSON text with the SVG, kit_stamp and kit_commit, and a PNG image. With kit_stamp, the server refuses a render when its kit is another kit.

## The kit

kit/ holds package.json, package-lock.json, entry.js and render.cjs of skills/coe-diagram/scripts/toolchain/ of tnwks-coe, at the commit in kit/COMMIT. tnwks-coe is private, and the image build can not read it, so the files are copies. Two checks keep them in step:

- render refuses a call whose kit_stamp is not the stamp of the image.
- tnwks-coe compares the stamp of its kit with the stamp of kit/ on main of this repository, and fails when they differ.

To update: copy the four files from tnwks-coe, write its commit in kit/COMMIT, and release.

## Workflow

This repo follows the app-repo standard in
[iT3E/app-repo-template](https://github.com/iT3E/app-repo-template), with
CI from [iT3E/github-workflows](https://github.com/iT3E/github-workflows);
`AGENTS.md` has the short version.

- Changes go through PRs, never straight to `main`. Merge only when every
  check is green (`gh-merge-safe.sh <pr> iT3E/tnwks-diagram-mcp`).
- `task precommit:init` installs the hooks: betterleaks, the privacy
  denylist (staged files, git identity, commit message) and prettier (after `npm ci`).
- Each PR adds a Changie fragment (`changie new`) or carries the
  `skip-changelog` label. Merging fragments cuts a release (`vX.Y.Z` tag,
  GitHub Release, image `:X.Y.Z`).
- Renovate keeps dependencies current. Patch, digest and non-0.x minor
  updates merge themselves once CI is green; majors wait for review on the
  Renovate Dashboard issue. Template releases arrive as their own
  `renovate/template` PRs.
