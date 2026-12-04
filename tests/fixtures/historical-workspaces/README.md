# Fixed synthetic historical workspaces

These are golden input files, not user data. Tests copy them to an isolated
temporary directory and never regenerate or overwrite them. `manifest.json`
records each file's byte length and SHA-256; the test verifies every entry.

| Release | Source commit |
| --- | --- |
| 0.11.24 | `799101b9901ee556094cb0eb6bb583a61ed12bae` |
| 0.11.30 | `ad77b5a81342df7f704ab209f107df2981702f99` |
| 0.11.33 | `0b14cf9c1468a520f7dcad842302bec54b4549d3` |
| 0.11.38 | `12902cc6be26d022730fabcc8f1b138e068d00eb` |

On 2026-12-04 the `public`, `server`, and `packaging` trees of each exact commit
were extracted with `git archive` into the project's isolated outputs area.
Each fixture was built with that commit's `createBusinessState`,
`ensureEcommerceCatalog`, `createBasisSnapshot`, `workbook`,
`parseEcommerceFile`, `createImportedTask`, and `inlineDrafts` functions.
The synthetic sheet has the historical 22-column format, one source row,
one task, one AI execution, and a human confirmation that followed a
classification change and return to the original classification.

Each resulting state/catalog passed **that historical commit's**
`validateWorkspace` before it was serialized. This proves compatibility with
the selected source snapshots, not a real business-machine acceptance result.
No installed workspace, model service, credentials, or network was accessed.

The 0.11.38 fixture also ran that version's `migrateLegacyConfirmations` once
with a fixed migration timestamp before validation. Its existing receipt and
matching system event are golden content. Earlier fixtures have no receipt;
0.11.39 must not fabricate one while reading them.

The tests also exercise sharded storage by converting a **copy**, restart
idempotence, archive encoding/decoding, a real staged restore transaction,
automatic built-in seed upgrade, missing/corrupt source files, broken references,
and immutable historical writes. The same stored old contract deliberately
continues to fail the current full business validator. New and affected open
workflows still use that validator through the mutation layer.
