# CMS delivery and editorial workspaces

## Where the content goes

The editorial review produces a platform-neutral JSON packet with a revision, title, section headings, existing and proposed copy, citations and an optional Schema.org entity. This release ships local CLI and MCP entry points and a dashboard for saved receipts. The workspace and CMS paths below are integration examples. Any adapter or workflow needs implementation and sandbox verification in the target environment.

### Historical Fibery example

The earlier n8n example staged proposed content updates as Fibery entities and wrote each draft to the entity’s rich-text document for editorial review. DatoCMS was the reference destination for a reviewed draft. The historical example covers editorial staging. Draft readback, preview and live publication require separate verification.

### Headless delivery

The editorial workspace stores the proposed change and review decision. The CMS stores the site’s content model and drafts. A separate frontend reads the CMS delivery API to render preview or published content. This lets one evidence packet drive different CMS integrations while the frontend retains control over page layouts, metadata and structured data.

```mermaid
flowchart TD
  A["Saved review receipt"] --> B["Fibery review"]
  A --> C["Notion review"]
  B --> D["Approved revision enters the CMS"]
  C --> D
  D --> E["Frontend preview and publication"]
```

## Content mapping

| Review or delivery field | Editorial workspace | CMS handoff |
| --- | --- | --- |
| Review key | Text property used to find the same review on retry | Stored with the delivery receipt |
| Target and locale | Reference to the canonical page and locale | Resolved to a server-side page or record binding |
| Base revision | Version of the page used to prepare the proposed copy | Compared with the current CMS record before a draft write |
| Title and sections | Title property and editable document with H2/H3 headings, text, lists, links and inline marks | Mapped to the site’s title, body and designated fields |
| Existing copy and evidence | Before/after reference and explicit source links | Applied only where the selected field mapping calls for them |
| Approved body digest | Digest of the exact approved editor body representation | Bound to the target, locale and base revision in the delivery receipt |
| State and result | Proposed, in review, approved, staged or held | Recorded draft ID, version, preview URL and readback result |

Treat a body edit as a new revision and review decision. Keep source and review metadata out of public fields unless an approved field explicitly displays them. Store the destination binding and write credential in the integration’s server-side configuration.

## Editorial workspace options

**Fibery** works well for staging structured update records and rich-text drafts. It is the workspace used in the original n8n workflow. **Notion** is also a good fit when the editorial team already reviews copy in a database and edits it in page bodies.

Other editorial workspaces can fit the same handoff when their API provides the proposed copy, the review decision and the approved revision. The downstream draft and preview steps stay the same.

## CMS destinations and headless capability

The same reviewed body can be adapted to these targets after their field mapping and draft behavior pass a sandbox check.

| Destination | Draft write and readback | Headless delivery |
| --- | --- | --- |
| **DatoCMS** | Use the Content Management API to update a mapped record in a sandbox environment. Match model, item, locale, field type and base version. Use HTML for an appropriate HTML field. For Structured Text, map headings, links, assets and blocks into validated DAST before updating the record. Read back the draft separately. | The frontend reads content through the GraphQL Content Delivery API. Use a separate preview configuration and publisher action. [Management API](https://www.datocms.com/docs/content-management-api) · [Structured Text](https://www.datocms.com/docs/structured-text/dast) |
| **WordPress** | Use the REST API for a new draft with `status: draft`. Map title and content to the relevant post type and authenticate server-to-server with an Application Password scoped by the WordPress user’s role. For an existing live page, stage in a sandbox or use the site’s tested revision workflow. | A separate frontend can read published content through the REST API. For preview, use an authenticated server-side fetch of the draft and restrict access to the preview route. [Posts REST API](https://developer.wordpress.org/rest-api/reference/posts/) · [Application Passwords](https://developer.wordpress.org/advanced-administration/security/application-passwords/) |
| **Drupal** | Enable the site’s JSON:API write operations for the test environment and use the appropriate content type endpoint. Validate field names, text format, language and the site’s moderation path on an unpublished test revision. | A separate frontend can consume published resources through JSON:API. Connect the preview route to the site’s authenticated readback for the chosen unpublished revision. [Create resources](https://www.drupal.org/docs/core-modules-and-themes/core-modules/jsonapi-module/creating-new-resources-post) · [Update resources](https://www.drupal.org/docs/core-modules-and-themes/core-modules/jsonapi-module/updating-existing-resources-patch) |
| **Umbraco CMS** | Use the installed version’s Management API documented by the site’s OpenAPI spec. Bind the document type, property aliases and culture, and use its draft-capable document operation. | Use the Content Delivery API for a separate frontend. Configure draft preview with the installed version’s preview settings and keep the preview credential server-side. [Management API](https://docs.umbraco.com/umbraco-cms/reference/management-api) · [Content Delivery API](https://docs.umbraco.com/umbraco-cms/reference/content-delivery-api) |
| **Custom CMS** | Define an authenticated draft endpoint with an idempotency key, expected base version, field allowlist and draft readback. Accept HTML, Markdown or versioned block JSON according to the content model. | Expose a published-only API for the frontend and isolate the preview channel. |

## Run the first headless publishing pilot

1. **Select one editor and one CMS sandbox.** Use one test page, one body field, one locale and credentials with draft access. In n8n, keep intake, approval readback and publish as separate workflow steps with separate identities where the platform supports them. Start with Manual Trigger and switch the approved-item reader to a schedule only after the manual path passes. [n8n HTTP Request node](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.httprequest/)
2. **Stage a draft.** Load the target record and confirm its base revision. Send the approved body in the exact field format. Keep the original revision, draft ID, expected digest and preview URL. Retry only after reading the target to determine whether the previous write succeeded.
3. **Verify the CMS draft and the preview.** Independently read back the mapped field and compare its canonical content. Open the frontend preview to verify headings, lists, links, metadata and the selected locale. Run the same input again and verify there is still one draft. Test an altered body and a stale target revision and require both to hold.
4. **Publish the reviewed draft.** Use the CMS’s separate publisher action after an authorized reviewer accepts that exact preview. Reopen the delivered page and compare it with the approved output. If the published page differs, stop rollout and use the saved previous revision and the site’s verified recovery path.
