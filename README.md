<!--
SPDX-FileCopyrightText: 2025 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)

SPDX-License-Identifier: Apache-2.0
-->

<!-- Improved compatibility of back to top link: See: https://github.com/othneildrew/Best-README-Template/pull/73 -->

<a id="readme-top"></a>

<!--
*** Thanks for checking out the Best-README-Template. If you have a suggestion
*** that would make this better, please fork the repo and create a pull request
*** or simply open an issue with the tag "enhancement".
*** Don't forget to give the project a star!
*** Thanks again! Now go create something AMAZING! :D
-->

<!-- PROJECT SHIELDS -->
<!--
*** I'm using markdown "reference style" links for readability.
*** Reference links are enclosed in brackets [ ] instead of parentheses ( ).
*** See the bottom of this document for the declaration of the reference variables
*** for contributors-url, forks-url, etc. This is an optional, concise syntax you may use.
*** https://www.markdownguide.org/basic-syntax/#reference-style-links
-->

[![project_license][license-shield]][license-url]

<!-- PROJECT LOGO -->
<br />
<div align="center">
  <a href="https://github.com/InditexTech/weavejs">
    <picture>
      <img src="images/logo.png" alt="Weave.js logo" width="80" height="80">
    </picture>
  </a>

<h3 align="center">Weave.js Backend Showcase</h3>

  <p align="center">
    Build visual collaborative tools like Excalidraw, Miro, Canva, or Figma!
    <br />
    <a href="https://inditextech.github.io/weavejs/latest/main/"><strong>Explore the docs »</strong></a>
    <br />
    <br />
    <a href="https://weavejs.cloud.inditex.com/">View Demo</a>
    &middot;
    <a href="https://github.com/InditexTech/weavejs-backend/issues/new?labels=bug&template=bug-report.md">Report Bug</a>
    &middot;
    <a href="https://github.com/InditexTech/weavejs-backend/issues/new?labels=enhancement&template=feature-request.md">Request Feature</a>
  </p>
</div>

<!-- TABLE OF CONTENTS -->
<!-- <details>
  <summary>Table of Contents</summary>
  <ol>
    <li>
      <a href="#about-the-project">About The Project</a>
      <ul>
        <li><a href="#built-with">Built With</a></li>
      </ul>
    </li>
    <li><a href="#license">License</a></li>
    <li><a href="#contact">Contact</a></li>
  </ol>
</details> -->

<!-- ABOUT THE PROJECT -->

## About The Project

[![Weave.js Screen Shot][product-screenshot]](images/screenshot.png)

This repository contain the Weave.js showcase backend, its a demo of a backend that handles
the real-time collaboration infrastructure for the Weave.js showcase frontend. It serves as the server-side component that:

- 🌐 Manages room sessions and user connections
- 🔄 Handles real-time synchronization of canvas state (e.g. using Yjs or WebSocket)
- 👥 Supports multi-user presence, awareness, and broadcasting
- 🔐 May include persistence, authentication, or permission logic

This backend is designed to demonstrate how Weave.js can be integrated into a full-stack collaborative environment, enabling live shared editing across clients.

<!-- <p align="right">(<a href="#readme-top">back to top</a>)</p> -->

### Built With

- [Express.js](https://expressjs.com/)

<!-- <p align="right">(<a href="#readme-top">back to top</a>)</p> -->

### Related repos

- [Weave.js](https://github.com/InditexTech/weavejs)
- Weave.js [showcase frontend](https://github.com/InditexTech/weavejs-frontend)

<!-- <p align="right">(<a href="#readme-top">back to top</a>)</p> -->

## Quickstart

You can locally launch the backend showcase by:

- Install dependencies with: `npm install`
- Create your local environment file from the template (from `/code`): `cp .env.example .env`
- Update `/code/.env` with the required values (including PostgreSQL and Azure variables).

- Start PostgreSQL with the provided compose file: `docker compose -f code/docker-compose.yml up -d db`
- Run database migrations (from `/code`): `cd code && npm run db:migrate:dev`
  - To target another environment without editing `.env`, use `npm run db:migrate:status:dev-env` and `npm run db:migrate:dev-env` (loads `code/.env.dev`), or the `:pro-env` variants (loads `code/.env.pro`). The `:local` variants (`db:migrate:local`, `db:migrate:status:local`) load `code/.env` explicitly. Check the `Target database:` line before confirming a migration.
- Run the backend (from `/code`): `cd code && npm run dev`

You'll need access to a:

- [Azure Web PubSub](https://azure.microsoft.com/es-es/products/web-pubsub) instance.
- [Azure Blob Storage](https://azure.microsoft.com/es-es/products/storage/blobs) instance.

## Terms and Privacy Policy acceptance

Users accept the Terms and the Privacy Policy when they sign in with a social provider. The client calls `signIn.social({ provider, additionalData: { accepted: [{ slug, version }] } })` with one entry for each of `legal-notice` and `privacy-policy`, at the current version. The backend validates the list before the provider redirect and, when the session is created, stores one record per document (user, document slug, version, `accept`, timestamp) in `weavejs_legal_acceptance`. The records are kept indefinitely, have no foreign key to the user and hold no IP, user agent or device data.

`POST /api/auth/sign-in/social` answers `400` (`code`, `message`) when:

- the acceptance is missing or incomplete (`LEGAL_ACCEPTANCE_MISSING`) or malformed (`LEGAL_ACCEPTANCE_INVALID`),
- a slug is unknown (`LEGAL_DOCUMENT_UNKNOWN`) or a version is not the current one (`LEGAL_VERSION_NOT_CURRENT`),
- the body carries an `idToken` (`LEGAL_ID_TOKEN_NOT_SUPPORTED`).

When a new version of a document is published, only versions marked `material` force re-acceptance. While a re-acceptance is pending, every route that needs a session answers `403` with `{ "code": "LEGAL_REACCEPTANCE_REQUIRED", "pending": [{ "slug", "version" }] }`. Two endpoints stay available (they sit next to `/api/auth`, not under `/api/v1`):

| Endpoint | Behavior |
| --- | --- |
| `GET /api/legal/acceptance/status` | `200 { "upToDate": boolean, "pending": [{ "slug", "version" }] }` |
| `POST /api/legal/acceptance` | Body `{ "accepted": [{ "slug", "version" }] }` with every pending slug at its current version. Stores `reaccept` records and answers `200` with the same body as the status endpoint. `400` for missing, unknown or outdated entries. |

Connections that are already open (Web PubSub sockets, MCP sessions) are not closed when a document becomes pending; their next HTTP request is answered with the `403`.

Configuration (see `code/.env.example`):

- `LEGAL_DOCUMENTS`: JSON keyed by slug (`legal-notice`, `privacy-policy`). Each slug lists its versions oldest first, the last one being the current one, as `{ "version": "...", "material": true|false }`. Required while enforcement is on; the API refuses to start without a valid value. Workers and other processes do not read it. Keep it in sync with the `version` and `material` front matter of the frontend documents.
- `LEGAL_ACCEPTANCE_REQUIRED`: enforcement is on unless this is `false`, `0`, `no` or `off`. While it is on the API also needs the database layer (`features.threads`) and refuses to start without it.

Rollout:

1. Back up `weavejs_notice_acceptance` in every environment, then run the migrations (they create `weavejs_legal_acceptance` and drop `weavejs_notice_acceptance`). The old per-room acceptance is gone: room endpoints ignore `acceptedPersonalDataNotice` and `noticeVersion`, so existing frontends keep working.
2. Deploy the backend with `LEGAL_DOCUMENTS` set and `LEGAL_ACCEPTANCE_REQUIRED=false` (or `features.threads` on). Remove `NOTICE_ACCEPTANCE_REQUIRED` and `NOTICE_VERSIONS_ACCEPTED` from every environment.
3. Release the frontend with the sign-in checkbox and the re-accept flow (`403 LEGAL_REACCEPTANCE_REQUIRED` and the sign-in error codes).
4. Remove the override so enforcement is on. Every existing user has no record and must accept once.
5. To roll back enforcement, set `LEGAL_ACCEPTANCE_REQUIRED=false`.

## License

This project is licensed under the terms of the [Apache-2.0](LICENSE) license.

© 2025 INDUSTRIA DE DISEÑO TEXTIL S.A. (INDITEX S.A.)

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- MARKDOWN LINKS & IMAGES -->
<!-- https://www.markdownguide.org/basic-syntax/#reference-style-links -->

[contributors-shield]: https://img.shields.io/github/contributors/InditexTech/weavejs.svg?style=for-the-badge
[contributors-url]: https://github.com/InditexTech/weavejs-backend/graphs/contributors
[forks-shield]: https://img.shields.io/github/forks/InditexTech/weavejs.svg?style=for-the-badge
[forks-url]: https://github.com/InditexTech/weavejs-backend/network/members
[stars-shield]: https://img.shields.io/github/stars/InditexTech/weavejs.svg?style=for-the-badge
[stars-url]: https://github.com/InditexTech/weavejs-backend/stargazers
[issues-shield]: https://img.shields.io/github/issues/InditexTech/weavejs.svg?style=for-the-badge
[issues-url]: https://github.com/InditexTech/weavejs-backend/issues
[license-shield]: https://img.shields.io/github/license/InditexTech/weavejs.svg?style=for-the-badge
[license-url]: https://github.com/InditexTech/weavejs-backend/LICENSE.txt
[product-screenshot]: images/screenshot.png
[Konva-url]: https://github.com/konvajs/konva
[Yjs-url]: https://github.com/yjs/yjs
[SyncedStore-url]: https://github.com/yousefed/SyncedStore
